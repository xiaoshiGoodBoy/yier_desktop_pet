# Windows 打包流程

本项目已经包含 Wails v3 的 Windows 构建配置。普通 Windows 10/11 x64 电脑直接使用 `wails3 build` 即可生成免安装版 `.exe`。

## 一、首次准备环境

已经成功打包过的电脑通常可以跳过本节，直接从“二、生成免安装版”开始。

需要安装：

- Go 1.25 或更高版本
- Node.js（包含 npm）
- Wails v3 CLI

在 PowerShell 中检查：

```powershell
go version
node --version
npm --version
wails3 doctor
```

如果没有 `wails3`，执行：

```powershell
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.0.0-beta.8
```

安装后重新打开 PowerShell。如果仍提示找不到命令，将 Go 的 bin 目录加入当前终端：

```powershell
$env:Path += ";$env:USERPROFILE\go\bin"
```

构建过程中会有子任务再次按名称执行 `wails3`，因此即使最外层通过绝对路径启动 CLI，也必须确保 `wails3` 所在目录已经加入 `PATH`。

## 二、生成免安装版

打开 PowerShell，进入项目根目录。以下示例假设项目位于 `D:\desktop_pet`：

```powershell
cd D:\desktop_pet
wails3 build
```

构建成功后的文件：

```text
D:\desktop_pet\bin\BubuDesktopPet.exe
```

这个 `.exe` 已经包含前端页面和小熊资源，可以单独复制到其他 Windows 10/11 x64 电脑运行。

## 三、运行验证

在项目根目录执行：

```powershell
.\bin\BubuDesktopPet.exe
```

建议依次检查：

1. 小熊窗口是否透明、置顶并能正常互动。
2. 管理页能否新增任务和事件提醒。
3. 点击“测试铃声提醒”，确认系统通知、声音和任务栏闪烁正常。
4. 在小熊窗口点击“已读”，确认闪烁和角标被清除。

首次触发通知时，请允许 Windows 通知权限。系统缺少 WebView2 Runtime 时，需要先安装 Microsoft Edge WebView2 Runtime。

## 四、生成安装程序（可选）

只有需要安装向导、安装目录和卸载入口时才需要这一步。

先安装 NSIS，并确认 PowerShell 能找到 `makensis`：

```powershell
makensis /VERSION
```

然后在项目根目录执行：

```powershell
wails3 package
```

默认生成：

```text
D:\desktop_pet\bin\BubuDesktopPet-amd64-installer.exe
```

仅当前用户安装、不申请管理员权限：

```powershell
wails3 package INSTALL_SCOPE=user
```

## 五、发布前修改版本号

版本信息位于 `build/config.yml`：

```yaml
info:
  version: "0.1.0"
```

修改版本号后重新执行：

```powershell
wails3 build
```

或者生成安装程序：

```powershell
wails3 package
```

## 常见问题

### 找不到 wails3

重新打开 PowerShell，或执行：

```powershell
$env:Path += ";$env:USERPROFILE\go\bin"
```

### 找不到 makensis

免安装版不需要 NSIS，直接执行 `wails3 build`。只有 `wails3 package` 才要求安装 NSIS。

### Windows 提示未知发布者

当前程序没有 Windows 代码签名证书，内部测试可以选择继续运行。正式对外发布时需要配置 Authenticode 代码签名。

### 双击没有出现窗口

先检查系统托盘中是否已有“一二”图标；也可以在 PowerShell 中运行程序，确认是否存在系统错误：

```powershell
.\bin\BubuDesktopPet.exe
```
