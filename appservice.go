package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/services/dock"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
)

type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type ChatRequest struct {
	RequestID        string        `json:"requestId,omitempty"`
	BaseURL          string        `json:"baseUrl"`
	APIKey           string        `json:"apiKey"`
	Model            string        `json:"model"`
	Protocol         string        `json:"protocol,omitempty"`
	WebSearch        bool          `json:"webSearch,omitempty"`
	SearchTool       string        `json:"searchTool,omitempty"`
	SearchProvider   string        `json:"searchProvider,omitempty"`
	TavilyAPIKey     string        `json:"tavilyApiKey,omitempty"`
	TavilyBaseURL    string        `json:"tavilyBaseUrl,omitempty"`
	TavilyDepth      string        `json:"tavilyDepth,omitempty"`
	TavilyMaxResults int           `json:"tavilyMaxResults,omitempty"`
	Messages         []ChatMessage `json:"messages"`
	Context          string        `json:"context,omitempty"`
	ExternalSearch   bool          `json:"-"`
	ExternalSources  []ChatSource  `json:"-"`
}

type ChatResponse struct {
	Reply string `json:"reply"`
}

type ModelRequest struct {
	BaseURL string `json:"baseUrl"`
	APIKey  string `json:"apiKey"`
}

type ModelListResponse struct {
	Models []string `json:"models"`
}

type SearchCapabilityRequest struct {
	BaseURL string `json:"baseUrl"`
	APIKey  string `json:"apiKey"`
	Model   string `json:"model"`
}

type SearchCapabilityResponse struct {
	Responses  bool   `json:"responses"`
	SearchTool string `json:"searchTool,omitempty"`
	Citations  bool   `json:"citations"`
	Message    string `json:"message"`
}

type ChatSource struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

type TavilyTestRequest struct {
	APIKey     string `json:"apiKey"`
	BaseURL    string `json:"baseUrl"`
	Depth      string `json:"depth"`
	MaxResults int    `json:"maxResults"`
}

type TavilyTestResponse struct {
	ResultCount int    `json:"resultCount"`
	Message     string `json:"message"`
}

type Reminder struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	Body          string `json:"body"`
	At            int64  `json:"at"`
	RepeatSeconds int64  `json:"repeatSeconds,omitempty"`
	FiredAt       int64  `json:"firedAt,omitempty"`
	SoundEnabled  *bool  `json:"soundEnabled,omitempty"`
	SoundType     string `json:"soundType,omitempty"`
}

type AppService struct {
	app           *application.App
	manager       *application.WebviewWindow
	pet           *application.WebviewWindow
	notifications *notifications.NotificationService
	dock          *dock.DockService
	timersMu      sync.Mutex
	timers        map[string]*time.Timer
	attentionMu   sync.Mutex
	attentionStop chan struct{}
	chatMu        sync.Mutex
	chatCancel    context.CancelFunc
}

func (s *AppService) ShowManager() {
	s.StopAttention()
	s.manager.Show()
	s.manager.UnMinimise()
	s.manager.Focus()
}

func (s *AppService) HideManager() {
	s.manager.Hide()
}

func (s *AppService) ShowPet() {
	s.pet.Show()
	s.pet.Focus()
}

func (s *AppService) HidePet() {
	s.pet.Hide()
}

func (s *AppService) Quit() {
	s.app.Quit()
}

func (s *AppService) Chat(request ChatRequest) (ChatResponse, error) {
	baseURL := strings.TrimSpace(request.BaseURL)
	if baseURL == "" || strings.TrimSpace(request.APIKey) == "" || strings.TrimSpace(request.Model) == "" {
		return ChatResponse{}, fmt.Errorf("请先填写 API 地址、API Key 和模型名称")
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		return ChatResponse{}, fmt.Errorf("API 地址无效")
	}
	if request.Protocol == "responses" {
		return s.chatResponses(request, baseURL)
	}
	endpoint := strings.TrimRight(baseURL, "/")
	if !strings.HasSuffix(endpoint, "/chat/completions") {
		if strings.HasSuffix(endpoint, "/v1") {
			endpoint += "/chat/completions"
		} else {
			endpoint += "/v1/chat/completions"
		}
	}

	messages := []ChatMessage{{
		Role:    "system",
		Content: "你是一二，一只温柔、活泼、简洁的桌面小熊。使用中文回答，通常控制在120字以内。你可以参考用户的本地任务和提醒，但不要声称已经创建、修改或删除任何数据。",
	}}
	if strings.TrimSpace(request.Context) != "" {
		messages = append(messages, ChatMessage{Role: "system", Content: "当前本地信息：\n" + request.Context})
	}
	for _, message := range request.Messages {
		role := strings.TrimSpace(message.Role)
		content := strings.TrimSpace(message.Content)
		if content == "" || (role != "user" && role != "assistant") {
			continue
		}
		if len(content) > 4000 {
			content = content[:4000]
		}
		messages = append(messages, ChatMessage{Role: role, Content: content})
	}
	if len(messages) <= 1 {
		return ChatResponse{}, fmt.Errorf("请输入聊天内容")
	}

	payload := map[string]interface{}{
		"model":       request.Model,
		"messages":    messages,
		"temperature": 0.7,
		"max_tokens":  500,
	}
	body, _ := json.Marshal(payload)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return ChatResponse{}, err
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return ChatResponse{}, fmt.Errorf("请求 AI 失败：%w", err)
	}
	defer response.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		var apiError struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(responseBody, &apiError)
		message := strings.TrimSpace(apiError.Error.Message)
		if message == "" {
			message = string(responseBody)
		}
		return ChatResponse{}, fmt.Errorf("AI 接口返回 %d：%s", response.StatusCode, message)
	}
	var result struct {
		Choices []struct {
			Message ChatMessage `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil || len(result.Choices) == 0 {
		return ChatResponse{}, fmt.Errorf("AI 返回格式无法识别")
	}
	reply := strings.TrimSpace(result.Choices[0].Message.Content)
	if reply == "" {
		return ChatResponse{}, fmt.Errorf("AI 没有返回文字内容")
	}
	return ChatResponse{Reply: reply}, nil
}

func (s *AppService) StopChat() {
	s.chatMu.Lock()
	if s.chatCancel != nil {
		s.chatCancel()
		s.chatCancel = nil
	}
	s.chatMu.Unlock()
}

func (s *AppService) ChatStream(request ChatRequest) error {
	baseURL := strings.TrimSpace(request.BaseURL)
	if baseURL == "" || strings.TrimSpace(request.APIKey) == "" || strings.TrimSpace(request.Model) == "" {
		return fmt.Errorf("请先填写 API 地址、API Key 和模型名称")
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		return fmt.Errorf("API 地址无效")
	}
	requestID := strings.TrimSpace(request.RequestID)
	if requestID == "" {
		requestID = fmt.Sprintf("chat-%d", time.Now().UnixNano())
	}
	s.StopChat()
	ctx, cancel := context.WithCancel(context.Background())
	s.chatMu.Lock()
	s.chatCancel = cancel
	s.chatMu.Unlock()
	defer func() {
		cancel()
		s.chatMu.Lock()
		s.chatCancel = nil
		s.chatMu.Unlock()
	}()
	if request.WebSearch && request.SearchProvider == "tavily" {
		s.emitChat("chat:status", requestID, map[string]interface{}{"status": "正在使用 Tavily 搜索…"})
		query := ""
		if len(request.Messages) > 0 {
			query = strings.TrimSpace(request.Messages[len(request.Messages)-1].Content)
		}
		searchContext, sources, searchErr := tavilySearch(ctx, TavilyTestRequest{
			APIKey: request.TavilyAPIKey, BaseURL: request.TavilyBaseURL,
			Depth: request.TavilyDepth, MaxResults: request.TavilyMaxResults,
		}, query)
		if searchErr != nil {
			return searchErr
		}
		request.Context += "\n联网搜索结果（必须依据这些来源回答，并在关键事实后标注[编号]）：\n" + searchContext
		request.WebSearch = false
		request.ExternalSearch = true
		request.ExternalSources = sources
		s.emitChat("chat:sources", requestID, map[string]interface{}{"sources": sources})
		s.emitChat("chat:status", requestID, map[string]interface{}{"status": "搜索完成，正在组织回答…"})
	}
	if request.Protocol == "responses" {
		return s.streamResponses(ctx, requestID, request, baseURL)
	}
	return s.streamChatCompletions(ctx, requestID, request, baseURL)
}

func (s *AppService) emitChat(name, requestID string, values map[string]interface{}) {
	values["requestId"] = requestID
	s.app.Event.Emit(name, values)
}

func (s *AppService) chatResponses(request ChatRequest, baseURL string) (ChatResponse, error) {
	endpoint := strings.TrimRight(baseURL, "/")
	if strings.HasSuffix(endpoint, "/responses") {
		// already complete
	} else if strings.HasSuffix(endpoint, "/v1") {
		endpoint += "/responses"
	} else {
		endpoint += "/v1/responses"
	}
	instructions := "你是一二，一只温柔、活泼、简洁的桌面小熊。使用中文回答，通常控制在120字以内。你可以参考用户的本地任务和提醒，但不要声称已经创建、修改或删除任何数据。"
	if strings.TrimSpace(request.Context) != "" {
		instructions += "\n当前本地信息：\n" + request.Context
	}
	input := make([]ChatMessage, 0, len(request.Messages))
	for _, message := range request.Messages {
		role := strings.TrimSpace(message.Role)
		content := strings.TrimSpace(message.Content)
		if content == "" || (role != "user" && role != "assistant") {
			continue
		}
		if len(content) > 4000 {
			content = content[:4000]
		}
		input = append(input, ChatMessage{Role: role, Content: content})
	}
	if len(input) == 0 {
		return ChatResponse{}, fmt.Errorf("请输入聊天内容")
	}
	payload := map[string]interface{}{
		"model":        request.Model,
		"instructions": instructions,
		"input":        input,
		"store":        false,
	}
	if request.WebSearch {
		payload["tools"] = []map[string]string{{"type": "web_search"}}
	}
	body, _ := json.Marshal(payload)
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return ChatResponse{}, err
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return ChatResponse{}, fmt.Errorf("请求 AI 失败：%w", err)
	}
	defer response.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 4<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		var apiError struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(responseBody, &apiError)
		message := strings.TrimSpace(apiError.Error.Message)
		if message == "" {
			message = strings.TrimSpace(string(responseBody))
		}
		return ChatResponse{}, fmt.Errorf("AI 接口返回 %d：%s", response.StatusCode, message)
	}
	var result struct {
		OutputText string `json:"output_text"`
		Output     []struct {
			Type    string `json:"type"`
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		} `json:"output"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return ChatResponse{}, fmt.Errorf("AI 返回格式无法识别")
	}
	reply := strings.TrimSpace(result.OutputText)
	if reply == "" {
		var parts []string
		for _, output := range result.Output {
			if output.Type != "message" {
				continue
			}
			for _, content := range output.Content {
				if content.Type == "output_text" && strings.TrimSpace(content.Text) != "" {
					parts = append(parts, content.Text)
				}
			}
		}
		reply = strings.TrimSpace(strings.Join(parts, "\n"))
	}
	if reply == "" {
		return ChatResponse{}, fmt.Errorf("AI 没有返回文字内容")
	}
	return ChatResponse{Reply: reply}, nil
}

func (s *AppService) responsesPayload(request ChatRequest, toolType string, stream bool) map[string]interface{} {
	instructions := "你是一二，一只温柔、活泼、简洁的桌面小熊。使用中文回答。需要实时信息时必须使用联网搜索，不要假装已经查询。你可以参考用户的本地任务和提醒，但不要声称已经创建、修改或删除任何数据。"
	if strings.TrimSpace(request.Context) != "" {
		instructions += "\n当前本地信息：\n" + request.Context
	}
	input := make([]ChatMessage, 0, len(request.Messages))
	for _, message := range request.Messages {
		role, content := strings.TrimSpace(message.Role), strings.TrimSpace(message.Content)
		if content != "" && (role == "user" || role == "assistant") {
			input = append(input, ChatMessage{Role: role, Content: content})
		}
	}
	payload := map[string]interface{}{"model": request.Model, "instructions": instructions, "input": input, "store": false, "stream": stream}
	if request.WebSearch && toolType != "" {
		payload["tools"] = []map[string]string{{"type": toolType}}
	}
	return payload
}

func responsesEndpoint(baseURL string) string {
	endpoint := strings.TrimRight(baseURL, "/")
	if strings.HasSuffix(endpoint, "/responses") {
		return endpoint
	}
	if strings.HasSuffix(endpoint, "/v1") {
		return endpoint + "/responses"
	}
	return endpoint + "/v1/responses"
}

func (s *AppService) streamResponses(ctx context.Context, requestID string, request ChatRequest, baseURL string) error {
	toolTypes := []string{""}
	if request.WebSearch {
		if request.SearchTool != "" {
			toolTypes = []string{request.SearchTool}
		} else {
			toolTypes = []string{"web_search_preview", "web_search"}
		}
	}
	var lastError error
	for index, toolType := range toolTypes {
		if index > 0 {
			s.emitChat("chat:status", requestID, map[string]interface{}{"status": "正在尝试兼容搜索模式…"})
		}
		err, retry := s.streamResponsesAttempt(ctx, requestID, request, baseURL, toolType)
		if err == nil {
			return nil
		}
		lastError = err
		if !retry || index == len(toolTypes)-1 {
			break
		}
	}
	return lastError
}

func (s *AppService) streamResponsesAttempt(ctx context.Context, requestID string, request ChatRequest, baseURL, toolType string) (error, bool) {
	body, _ := json.Marshal(s.responsesPayload(request, toolType, true))
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodPost, responsesEndpoint(baseURL), bytes.NewReader(body))
	if err != nil {
		return err, false
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Accept", "text/event-stream")
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	s.emitChat("chat:status", requestID, map[string]interface{}{"status": map[bool]string{true: "正在联网搜索…", false: "正在连接模型…"}[request.WebSearch]})
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return fmt.Errorf("请求 AI 失败：%w", err), false
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
		message := strings.TrimSpace(string(responseBody))
		retry := request.WebSearch && (strings.Contains(strings.ToLower(message), "tool") || strings.Contains(strings.ToLower(message), "web_search"))
		return fmt.Errorf("AI 接口返回 %d：%s", response.StatusCode, message), retry
	}
	contentType := response.Header.Get("Content-Type")
	if !strings.Contains(contentType, "text/event-stream") {
		responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 4<<20))
		sources := extractChatSources(responseBody)
		searched := strings.Contains(strings.ToLower(string(responseBody)), "web_search_call") || len(sources) > 0
		var result struct {
			OutputText string `json:"output_text"`
			Output     []struct {
				Type    string                        `json:"type"`
				Content []struct{ Type, Text string } `json:"content"`
			} `json:"output"`
		}
		if err := json.Unmarshal(responseBody, &result); err != nil {
			return fmt.Errorf("AI 返回格式无法识别"), false
		}
		reply := strings.TrimSpace(result.OutputText)
		if reply == "" {
			for _, output := range result.Output {
				for _, content := range output.Content {
					if content.Type == "output_text" {
						reply += content.Text
					}
				}
			}
		}
		if reply == "" {
			return fmt.Errorf("AI 没有返回文字内容"), false
		}
		s.emitChat("chat:delta", requestID, map[string]interface{}{"delta": reply})
		if len(sources) > 0 {
			s.emitChat("chat:sources", requestID, map[string]interface{}{"sources": sources})
		}
		if request.ExternalSearch {
			sources = mergeChatSources(request.ExternalSources, sources)
			searched = true
		}
		s.emitChat("chat:done", requestID, map[string]interface{}{"searched": searched, "sources": sources})
		if request.WebSearch && toolType == "web_search" && !searched && len(sources) == 0 {
			return fmt.Errorf("web_search 未返回搜索事件"), true
		}
		return nil, false
	}

	scanner := bufio.NewScanner(response.Body)
	scanner.Buffer(make([]byte, 64*1024), 2<<20)
	searched := false
	sources := []ChatSource{}
	sawText := false
	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" {
			continue
		}
		var event struct {
			Type  string `json:"type"`
			Delta string `json:"delta"`
			Item  struct {
				Type string `json:"type"`
			} `json:"item"`
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal([]byte(data), &event) != nil {
			continue
		}
		newSources := extractChatSources([]byte(data))
		if len(newSources) > 0 {
			sources = mergeChatSources(sources, newSources)
			searched = true
			s.emitChat("chat:sources", requestID, map[string]interface{}{"sources": sources})
		}
		eventType := event.Type
		if eventType == "response.output_item.added" && event.Item.Type != "" {
			eventType = event.Item.Type
		}
		switch eventType {
		case "response.output_text.delta":
			if event.Delta != "" {
				sawText = true
				s.emitChat("chat:delta", requestID, map[string]interface{}{"delta": event.Delta})
			}
		case "response.web_search_call.in_progress", "response.web_search_call.searching":
			searched = true
			s.emitChat("chat:status", requestID, map[string]interface{}{"status": "正在搜索实时信息…"})
		case "response.web_search_call.completed":
			searched = true
			s.emitChat("chat:status", requestID, map[string]interface{}{"status": "搜索完成，正在整理回答…"})
		case "response.failed", "error":
			return fmt.Errorf("AI 流式请求失败：%s", event.Error.Message), false
		}
	}
	if err := scanner.Err(); err != nil && ctx.Err() == nil {
		return err, false
	}
	if ctx.Err() != nil {
		return fmt.Errorf("已停止生成"), false
	}
	if request.ExternalSearch {
		sources = mergeChatSources(request.ExternalSources, sources)
		searched = true
	}
	s.emitChat("chat:done", requestID, map[string]interface{}{"searched": searched, "sources": sources})
	if request.WebSearch && toolType == "web_search" && !searched && len(sources) == 0 && !sawText {
		return fmt.Errorf("web_search 未返回搜索事件"), true
	}
	return nil, false
}

func extractChatSources(data []byte) []ChatSource {
	var value interface{}
	if json.Unmarshal(data, &value) != nil {
		return nil
	}
	result := []ChatSource{}
	var walk func(interface{})
	walk = func(item interface{}) {
		switch current := item.(type) {
		case map[string]interface{}:
			urlValue, _ := current["url"].(string)
			typeValue, _ := current["type"].(string)
			if strings.TrimSpace(urlValue) != "" && (typeValue == "url_citation" || strings.HasPrefix(urlValue, "http")) {
				title, _ := current["title"].(string)
				if strings.TrimSpace(title) == "" {
					title = urlValue
				}
				result = mergeChatSources(result, []ChatSource{{Title: title, URL: urlValue}})
			}
			for _, child := range current {
				walk(child)
			}
		case []interface{}:
			for _, child := range current {
				walk(child)
			}
		}
	}
	walk(value)
	return result
}

func mergeChatSources(existing, incoming []ChatSource) []ChatSource {
	seen := map[string]bool{}
	for _, item := range existing {
		seen[item.URL] = true
	}
	for _, item := range incoming {
		if item.URL != "" && !seen[item.URL] {
			existing = append(existing, item)
			seen[item.URL] = true
		}
	}
	return existing
}

func (s *AppService) streamChatCompletions(ctx context.Context, requestID string, request ChatRequest, baseURL string) error {
	endpoint := strings.TrimRight(baseURL, "/")
	if !strings.HasSuffix(endpoint, "/chat/completions") {
		if strings.HasSuffix(endpoint, "/v1") {
			endpoint += "/chat/completions"
		} else {
			endpoint += "/v1/chat/completions"
		}
	}
	systemContent := "你是一二，一只温柔活泼的桌面小熊。使用中文简洁回答。"
	if strings.TrimSpace(request.Context) != "" {
		systemContent += "\n" + request.Context
	}
	messages := []ChatMessage{{Role: "system", Content: systemContent}}
	messages = append(messages, request.Messages...)
	body, _ := json.Marshal(map[string]interface{}{"model": request.Model, "messages": messages, "stream": true})
	httpRequest, _ := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Accept", "text/event-stream")
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	s.emitChat("chat:status", requestID, map[string]interface{}{"status": "正在连接模型…"})
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		data, _ := io.ReadAll(response.Body)
		return fmt.Errorf("AI 接口返回 %d：%s", response.StatusCode, data)
	}
	scanner := bufio.NewScanner(response.Body)
	scanner.Buffer(make([]byte, 64*1024), 2<<20)
	for scanner.Scan() {
		line := scanner.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" {
			continue
		}
		var event struct {
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
			} `json:"choices"`
		}
		if json.Unmarshal([]byte(data), &event) == nil && len(event.Choices) > 0 && event.Choices[0].Delta.Content != "" {
			s.emitChat("chat:delta", requestID, map[string]interface{}{"delta": event.Choices[0].Delta.Content})
		}
	}
	if ctx.Err() != nil {
		return fmt.Errorf("已停止生成")
	}
	s.emitChat("chat:done", requestID, map[string]interface{}{"searched": request.ExternalSearch, "sources": request.ExternalSources})
	return scanner.Err()
}

func (s *AppService) ListModels(request ModelRequest) (ModelListResponse, error) {
	baseURL := strings.TrimSpace(request.BaseURL)
	if baseURL == "" || strings.TrimSpace(request.APIKey) == "" {
		return ModelListResponse{}, fmt.Errorf("请先填写 API 地址和 API Key")
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Host == "" {
		return ModelListResponse{}, fmt.Errorf("API 地址无效")
	}
	endpoint := strings.TrimRight(baseURL, "/")
	if strings.HasSuffix(endpoint, "/chat/completions") {
		endpoint = strings.TrimSuffix(endpoint, "/chat/completions") + "/models"
	} else if strings.HasSuffix(endpoint, "/v1") {
		endpoint += "/models"
	} else {
		endpoint += "/v1/models"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return ModelListResponse{}, err
	}
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return ModelListResponse{}, fmt.Errorf("获取模型失败：%w", err)
	}
	defer response.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(response.Body, 2<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return ModelListResponse{}, fmt.Errorf("模型接口返回 %d：%s", response.StatusCode, strings.TrimSpace(string(responseBody)))
	}
	var result struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return ModelListResponse{}, fmt.Errorf("模型列表格式无法识别")
	}
	models := make([]string, 0, len(result.Data))
	for _, item := range result.Data {
		if id := strings.TrimSpace(item.ID); id != "" {
			models = append(models, id)
		}
	}
	if len(models) == 0 {
		return ModelListResponse{}, fmt.Errorf("接口没有返回可用模型")
	}
	return ModelListResponse{Models: models}, nil
}

func (s *AppService) DetectSearchCapability(request SearchCapabilityRequest) (SearchCapabilityResponse, error) {
	if strings.TrimSpace(request.BaseURL) == "" || strings.TrimSpace(request.APIKey) == "" || strings.TrimSpace(request.Model) == "" {
		return SearchCapabilityResponse{}, fmt.Errorf("请先填写 API 地址、API Key 和模型")
	}
	for _, toolType := range []string{"web_search_preview", "web_search"} {
		chatRequest := ChatRequest{
			BaseURL: request.BaseURL, APIKey: request.APIKey, Model: request.Model,
			Protocol: "responses", WebSearch: true, SearchTool: toolType,
			Messages: []ChatMessage{{Role: "user", Content: "请联网查询当前 UTC 日期，并在回答中附上一个来源链接。只需一句话。"}},
		}
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		result, err := s.probeSearch(ctx, chatRequest, toolType)
		cancel()
		if err == nil && (result.searched || result.citations) {
			return SearchCapabilityResponse{Responses: true, SearchTool: toolType, Citations: result.citations, Message: "联网搜索可用"}, nil
		}
	}
	return SearchCapabilityResponse{Responses: true, Message: "Responses 对话可用，但未检测到标准联网搜索事件或引用"}, nil
}

type searchProbeResult struct {
	searched  bool
	citations bool
}

func (s *AppService) probeSearch(ctx context.Context, request ChatRequest, toolType string) (searchProbeResult, error) {
	body, _ := json.Marshal(s.responsesPayload(request, toolType, false))
	httpRequest, _ := http.NewRequestWithContext(ctx, http.MethodPost, responsesEndpoint(request.BaseURL), bytes.NewReader(body))
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Authorization", "Bearer "+request.APIKey)
	response, err := http.DefaultClient.Do(httpRequest)
	if err != nil {
		return searchProbeResult{}, err
	}
	defer response.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(response.Body, 4<<20))
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return searchProbeResult{}, fmt.Errorf("HTTP %d", response.StatusCode)
	}
	text := strings.ToLower(string(data))
	return searchProbeResult{
		searched:  strings.Contains(text, "web_search_call") || strings.Contains(text, "web_search_preview"),
		citations: strings.Contains(text, "url_citation") || strings.Contains(text, "output_text.annotation"),
	}, nil
}

func (s *AppService) RequestNotificationPermission() (bool, error) {
	return s.notifications.RequestNotificationAuthorization()
}

func (s *AppService) SyncReminders(reminders []Reminder) error {
	s.timersMu.Lock()
	defer s.timersMu.Unlock()

	for _, timer := range s.timers {
		timer.Stop()
	}
	s.timers = make(map[string]*time.Timer, len(reminders))

	now := time.Now()
	for _, reminder := range reminders {
		if reminder.ID == "" || reminder.Title == "" {
			continue
		}
		at := time.UnixMilli(reminder.At)
		if !at.After(now) {
			continue
		}
		s.scheduleLocked(reminder, at.Sub(now))
	}
	return nil
}

func (s *AppService) TestReminder(soundEnabled bool, soundType string) {
	reminder := Reminder{
		ID:           fmt.Sprintf("test-%d", time.Now().UnixNano()),
		Title:        "一二提醒你",
		Body:         "这是一条带铃声的测试提醒。",
		At:           time.Now().Add(2 * time.Second).UnixMilli(),
		SoundEnabled: &soundEnabled,
		SoundType:    soundType,
	}
	s.timersMu.Lock()
	s.scheduleLocked(reminder, 2*time.Second)
	s.timersMu.Unlock()
}

func (s *AppService) StopAttention() {
	s.attentionMu.Lock()
	if s.attentionStop != nil {
		close(s.attentionStop)
		s.attentionStop = nil
	}
	s.attentionMu.Unlock()
	s.manager.Flash(false)
	if s.dock != nil {
		_ = s.dock.RemoveBadge()
	}
}

func (s *AppService) UpdateUnreadCount(count int) {
	if count <= 0 {
		s.StopAttention()
		return
	}
	if s.dock != nil {
		_ = s.dock.SetBadge(strconv.Itoa(count))
	}
}

func (s *AppService) startAttention() {
	s.manager.Flash(true)
	if runtime.GOOS != "darwin" {
		return
	}

	s.attentionMu.Lock()
	if s.attentionStop != nil {
		close(s.attentionStop)
	}
	stop := make(chan struct{})
	s.attentionStop = stop
	s.attentionMu.Unlock()

	go func() {
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				s.manager.Flash(true)
			case <-stop:
				return
			}
		}
	}()
}

func (s *AppService) scheduleLocked(reminder Reminder, delay time.Duration) {
	reminderCopy := reminder
	s.timers[reminder.ID] = time.AfterFunc(delay, func() {
		s.fireReminder(reminderCopy)
		s.timersMu.Lock()
		defer s.timersMu.Unlock()
		delete(s.timers, reminderCopy.ID)
		if reminderCopy.RepeatSeconds > 0 {
			reminderCopy.At = time.Now().Add(time.Duration(reminderCopy.RepeatSeconds) * time.Second).UnixMilli()
			s.scheduleLocked(reminderCopy, time.Duration(reminderCopy.RepeatSeconds)*time.Second)
		}
	})
}

func (s *AppService) fireReminder(reminder Reminder) {
	reminder.FiredAt = time.Now().UnixMilli()
	// Play one native alert sound ourselves. Relying only on the notification
	// centre's default sound is unreliable when the app is in the foreground or
	// the platform decides to coalesce notifications. The toast is marked silent
	// below so users never hear two sounds for one reminder.
	if reminder.SoundEnabled == nil || *reminder.SoundEnabled {
		playReminderSound(reminder.SoundType)
	}
	err := s.notifications.SendNotification(notifications.NotificationOptions{
		ID:                reminder.ID,
		Title:             reminder.Title,
		Body:              reminder.Body,
		Sound:             &notifications.NotificationSound{Silent: true},
		ThreadID:          "bubu-reminders",
		InterruptionLevel: notifications.InterruptionLevelActive,
	})
	if err != nil {
		fmt.Printf("send reminder %s: %v\n", reminder.ID, err)
	}

	if s.dock != nil {
		_ = s.dock.SetBadge("1")
	}
	if runtime.GOOS == "windows" {
		s.manager.Show()
		s.manager.Minimise()
	}
	s.startAttention()
	s.pet.Show()
	s.app.Event.Emit("reminder:fired", reminder)
}
