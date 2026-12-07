package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type tavilyResult struct {
	Title   string  `json:"title"`
	URL     string  `json:"url"`
	Content string  `json:"content"`
	Score   float64 `json:"score"`
}

type tavilyResponse struct {
	Answer  string         `json:"answer"`
	Results []tavilyResult `json:"results"`
}

func tavilySearch(ctx context.Context, request TavilyTestRequest, query string) (string, []ChatSource, error) {
	apiKey := strings.TrimSpace(request.APIKey)
	if apiKey == "" {
		return "", nil, fmt.Errorf("")
	}
	baseURL := strings.TrimRight(strings.TrimSpace(request.BaseURL), "/")
	if baseURL == "" {
		baseURL = "https://api.tavily.com"
	}
	if !strings.HasSuffix(baseURL, "/search") {
		baseURL += "/search"
	}
	depth := request.Depth
	if depth != "advanced" {
		depth = "basic"
	}
	maxResults := request.MaxResults
	if maxResults < 1 || maxResults > 10 {
		maxResults = 5
	}
	payload := map[string]interface{}{
		"query":               query,
		"search_depth":        depth,
		"max_results":         maxResults,
		"include_answer":      false,
		"include_raw_content": false,
	}
	body, _ := json.Marshal(payload)
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL, bytes.NewReader(body))
	if err != nil {
		return "", nil, err
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Authorization", "Bearer "+apiKey)
	client := &http.Client{Timeout: 30 * time.Second}
	response, err := client.Do(httpRequest)
	if err != nil {
		return "", nil, fmt.Errorf("Tavily 请求失败：%w", err)
	}
	defer response.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 3<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", nil, fmt.Errorf("Tavily 返回 %d：%s", response.StatusCode, strings.TrimSpace(string(responseBody)))
	}
	var result tavilyResponse
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return "", nil, fmt.Errorf("Tavily 返回格式无法识别")
	}
	if len(result.Results) == 0 {
		return "", nil, fmt.Errorf("Tavily 没有返回搜索结果")
	}
	var contextBuilder strings.Builder
	sources := make([]ChatSource, 0, len(result.Results))
	for index, item := range result.Results {
		title, sourceURL, content := strings.TrimSpace(item.Title), strings.TrimSpace(item.URL), strings.TrimSpace(item.Content)
		if sourceURL == "" || content == "" {
			continue
		}
		if title == "" {
			title = sourceURL
		}
		fmt.Fprintf(&contextBuilder, "[%d] %s\nURL: %s\n摘要: %s\n\n", index+1, title, sourceURL, content)
		sources = append(sources, ChatSource{Title: title, URL: sourceURL})
	}
	return strings.TrimSpace(contextBuilder.String()), sources, nil
}

func (s *AppService) TestTavily(request TavilyTestRequest) (TavilyTestResponse, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	_, sources, err := tavilySearch(ctx, request, "OpenAI latest news")
	if err != nil {
		return TavilyTestResponse{}, err
	}
	return TavilyTestResponse{ResultCount: len(sources), Message: fmt.Sprintf("Tavily 连接成功，返回 %d 个结果", len(sources))}, nil
}
