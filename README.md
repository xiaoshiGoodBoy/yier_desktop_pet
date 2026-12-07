# 一二桌面宠物

“一二”是使用 Go 与 Wails v3 开发的桌面宠物，支持 macOS 和 Windows。应用由透明、无边框、始终置顶的宠物窗口和日常管理面板组成：小熊负责陪伴、互动和提醒，管理面板负责任务、事件、日志与历史记录。

这是独立桌面程序，不需要浏览器或单独启动本地 Web 服务。

## 效果预览

### 桌面陪伴与奔跑动画

<p align="center">
  <img src="docs/images/desktop-pet-running.png" alt="一二桌面宠物奔跑效果" width="420">
</p>

小熊常驻桌面，通过透明窗口提供站立、坐下、玩耍、投喂、摸摸、奔跑和提醒反馈。自动奔跑只移动窗口内部的小熊，不会改变宠物窗口的位置。

### 快速事件提醒

<p align="center">
  <img src="docs/images/quick-reminder.png" alt="桌面宠物快速新增事件提醒" width="420">
</p>

可以直接从宠物窗口新增事件，使用 10 分钟、30 分钟和 1 小时快捷时间，也可以自行选择日期与时间。

## 功能介绍

### 桌面宠物

- 透明无边框、始终置顶，可拖动和隐藏。
- 系统托盘支持显示宠物、打开管理页和退出。
- 点击小熊可在站立与坐姿间切换。
- 玩耍、投喂、摸摸、休息互动。
- 待机、站坐、玩耍、摸摸、投喂和奔跑逐帧动画。
- 音符、星光、食物、爱心和地面阴影效果。
- 鼠标经过时有轻微视差反馈。
- 自动奔跑开关及 10 秒、20 秒、30 秒、1 分钟、5 分钟间隔。
- 奔跑只发生在透明窗口内部，不移动桌面窗口。
- 宠物窗口可快速新增事件提醒、查看未读提醒并标记已读。

### 管理面板

- 本地注册、登录和退出，数据按账号隔离。
- 今日工作任务：日期、优先级、完成状态和删除。
- 事件提醒：日期、时间、备注和删除。
- 陪伴日志、互动记录和今日小结。
- 晚间日报提醒、久坐提醒和系统铃声测试。
- 已触发提醒历史，支持按日期与类型筛选。
- 自动奔跑开关和间隔设置。

### 本机通知

- 到点发送 macOS/Windows 系统通知。
- 未读数量、Dock/任务栏角标与注意力提示。
- Windows 任务栏闪烁，macOS Dock 角标。
- 提醒触发后写入本地历史记录。

## 项目结构

```text
desktop_pet/
├── main.go                    # 应用、窗口、托盘和原生服务注册
├── appservice.go              # 通知调度、角标和窗口控制
├── frontend/
│   ├── index.html             # 管理面板
│   ├── pet.html               # 透明宠物窗口
│   ├── src/native.ts          # 原生 API、提醒、自动奔跑调度
│   └── public/                # 页面逻辑、样式和动画资源
├── tools/                     # 图片拆分和动画图集生成脚本
├── build/
│   ├── config.yml             # 名称、版本和开发配置
│   ├── darwin/                # macOS 构建配置
│   └── windows/               # Windows 构建配置
├── db/                        # 预留 MySQL 8 表结构
├── robot_firmware/            # ESP32-S3 实验固件
├── Taskfile.yml
├── WINDOWS_BUILD.md
├── go.mod
└── frontend/package.json
```

`frontend/dist/` 是生成目录，最终通过 `go:embed` 打入桌面程序。项目只维护 `frontend/` 这一套界面源码。

## 环境要求

- Go 1.25+
- Node.js 20+ 和 npm
- Wails CLI `v3.0.0-beta.8`
- macOS：Xcode Command Line Tools，macOS 12+
- Windows：Windows 10/11 x64、WebView2 Runtime
- NSIS：仅生成 Windows 安装程序时需要

安装匹配版本的 Wails CLI：

```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.8
```

检查环境：

```bash
go version
node --version
npm --version
wails3 doctor
```

如果提示找不到 `wails3`，把 Go bin 加入 `PATH`。

macOS/Linux：

```bash
export PATH="$(go env GOPATH)/bin:$PATH"
```

Windows PowerShell：

```powershell
$env:Path += ";$env:USERPROFILE\go\bin"
```

## 安装依赖

所有命令都在项目根目录运行：

```bash
cd /Volumes/jiuha-D/go_project/desktop_pet
cd frontend
npm install
cd ..
go mod download
```

## 开发运行

推荐使用 Wails 开发模式：

```bash
wails3 dev
```

等价的显式命令：

```bash
wails3 dev -config ./build/config.yml -port 9245
```

只构建前端：

```bash
cd frontend
npm run build
```

运行 Go 检查：

```bash
go test ./...
```

缓存无写入权限时：

```bash
GOCACHE=/tmp/desktop-pet-gocache go test ./...
```

## macOS 打包

生成 `.app`：

```bash
wails3 package
```

输出与运行：

```text
bin/BubuDesktopPet.app
```

```bash
open bin/BubuDesktopPet.app
```

生成同时支持 Apple Silicon 和 Intel 的应用：

```bash
wails3 task darwin:package:universal
```

生成 DMG：

```bash
wails3 task darwin:package:dmg
```

普通构建使用临时签名，适合本机测试。对外发布需要 Developer ID 签名与 Apple 公证。

## Windows 打包

详细首次配置见 [WINDOWS_BUILD.md](WINDOWS_BUILD.md)。

在 Windows 项目根目录生成免安装 EXE：

```powershell
wails3 build
.\bin\BubuDesktopPet.exe
```

输出：

```text
bin\BubuDesktopPet.exe
```

在 macOS 交叉编译 Windows x64：

```bash
export PATH="$(go env GOPATH)/bin:$PATH"
GOARCH=amd64 wails3 build GOOS=windows
```

必须保证 `wails3` 在 `PATH` 中。只用 `/tmp/.../wails3 build` 的绝对路径会导致内部 `wails3 generate syso` 子任务报找不到命令。

生成 Windows 安装程序需要 NSIS：

```powershell
makensis /VERSION
wails3 package
```

仅当前用户安装：

```powershell
wails3 package INSTALL_SCOPE=user
```

正式发布建议配置 Authenticode 证书，否则 Windows 会显示“未知发布者”。

## 动画资源

宠物使用 Canvas 状态机播放完整角色精灵图，每帧都是完整小熊，避免手脚拆分产生接缝。

```text
frontend/public/assets/
├── bear_animation_v2/         # 待机、站坐、投喂等动画
├── bear_play_v2/              # GIF 拆出的玩耍动画
├── bear_pet_v1/               # 摸摸动画
├── bear_run_v1/               # 奔跑动画
└── bear_parts_v1/             # 早期分层素材与锚点
```

处理脚本：

```text
tools/
├── build_bear_sprites.py
├── extract_play_gif.py
├── build_bear_pet.py
├── build_bear_run.py
└── split_bear_parts.py
```

脚本依赖 Pillow：

```bash
python3 -m pip install Pillow
```

重新生成示例：

```bash
python3 tools/extract_play_gif.py
python3 tools/build_bear_pet.py
python3 tools/build_bear_run.py
python3 tools/build_bear_sprites.py
```

部分脚本的源素材路径指向开发时上传的本地文件。在其他电脑重复生成前，需要将原始素材复制到项目并修改脚本顶部路径。应用构建本身不需要重新运行这些脚本，生成资源已保存在项目中。

## 数据存储

当前为本地离线模式：

- 账号、任务、事件、日志、历史和动画设置保存在 WebView `localStorage`。
- 数据通过用户 ID 后缀隔离。
- 不同电脑间不会自动同步。
- `db/schema.sql` 是未来 MySQL 8 后端的预留结构，当前应用未直接连接数据库。

本地登录适合个人体验，不等同于服务器认证。正式跨设备同步需要后端 API、服务端密码哈希、令牌认证和数据库连接层。

## 托盘和退出

关闭管理面板或宠物窗口时只是隐藏窗口，不会结束应用。可以通过系统托盘执行：

- 显示一二
- 打开管理页
- 退出

只有选择“退出”才会彻底结束程序。

## 修改版本号

版本位于 `build/config.yml`：

```yaml
info:
  version: "0.1.0"
```

修改后执行：

```bash
wails3 task common:update:build-assets
wails3 package
```

## 常见问题

### `wails3: command not found`

确认 CLI 已安装，并将 `$(go env GOPATH)/bin` 加入 `PATH`。

### macOS 无法打开 `.app`

```bash
codesign --verify --deep --strict --verbose=2 bin/BubuDesktopPet.app
open bin/BubuDesktopPet.app
```

如果被 Gatekeeper 拦截，请在“系统设置 → 隐私与安全性”中允许打开。

### 提醒没有声音

- 检查系统通知权限和勿扰模式。
- 确认事件时间晚于当前时间。
- 在管理面板点击“测试铃声提醒”。

### 自动奔跑没有触发

- 在管理面板“提醒”区域开启“自动奔跑”。
- 选择奔跑间隔。
- 互动后会暂时推迟下一次奔跑。
- 奔跑只移动窗口内的小熊，不移动桌面窗口。

## ESP32-S3 机器人实验

固件位于 [robot_firmware](robot_firmware/)：

- [固件介绍](robot_firmware/README.md)
- [烧录流程](robot_firmware/FLASHING.md)
- [依赖下载说明](robot_firmware/DOWNLOAD_REQUIRED.md)

机器人固件是独立实验模块，不参与桌面应用默认构建。
