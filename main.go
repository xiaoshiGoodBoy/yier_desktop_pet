package main

import (
	"embed"
	"log"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/services/dock"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

func main() {
	app := application.New(application.Options{
		Name:        "一二桌面宠物",
		Description: "提供陪伴、日志、日报和提醒的桌面宠物",
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
	})
	app.SetIcon(appIcon)
	notificationService := notifications.New()
	dockService := dock.New()

	manager := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "manager",
		Title:            "一二桌面宠物",
		Width:            1180,
		Height:           780,
		MinWidth:         900,
		MinHeight:        650,
		Hidden:           true,
		URL:              "/",
		BackgroundColour: application.NewRGB(248, 244, 239),
		InitialPosition:  application.WindowCentered,
	})

	pet := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "pet",
		Title:            "一二",
		Width:            330,
		Height:           400,
		MinWidth:         330,
		MinHeight:        400,
		MaxWidth:         330,
		MaxHeight:        400,
		DisableResize:    true,
		Frameless:        true,
		AlwaysOnTop:      true,
		URL:              "/pet.html",
		BackgroundType:   application.BackgroundTypeTransparent,
		BackgroundColour: application.NewRGBA(0, 0, 0, 0),
		InitialPosition:  application.WindowCentered,
		Mac: application.MacWindow{
			Backdrop:      application.MacBackdropTransparent,
			DisableShadow: true,
			CornerType:    application.MacWindowCornerTypeSquare,
			WindowLevel:   application.MacWindowLevelFloating,
			CollectionBehavior: application.MacWindowCollectionBehaviorCanJoinAllSpaces |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary,
		},
		Windows: application.WindowsWindow{
			HiddenOnTaskbar:                   true,
			DisableFramelessWindowDecorations: true,
		},
	})

	service := &AppService{
		app:           app,
		manager:       manager,
		pet:           pet,
		notifications: notificationService,
		dock:          dockService,
		timers:        make(map[string]*time.Timer),
	}
	app.RegisterService(application.NewService(service))
	app.RegisterService(application.NewService(notificationService))
	app.RegisterService(application.NewService(dockService))
	notificationService.OnNotificationResponse(func(_ notifications.NotificationResult) {
		service.ShowManager()
	})

	manager.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		event.Cancel()
		manager.Hide()
	})
	pet.RegisterHook(events.Common.WindowClosing, func(event *application.WindowEvent) {
		event.Cancel()
		pet.Hide()
	})

	tray := app.SystemTray.New()
	tray.SetIcon(appIcon)
	tray.SetLabel("一二")
	menu := app.NewMenu()
	menu.Add("显示一二").OnClick(func(_ *application.Context) { service.ShowPet() })
	menu.Add("打开管理页").OnClick(func(_ *application.Context) { service.ShowManager() })
	menu.AddSeparator()
	menu.Add("退出").OnClick(func(_ *application.Context) { app.Quit() })
	tray.SetMenu(menu)

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
