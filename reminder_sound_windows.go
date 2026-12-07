//go:build windows

package main

import (
	"runtime"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	winmmDLL  = windows.NewLazySystemDLL("winmm.dll")
	playSound = winmmDLL.NewProc("PlaySoundW")
)

func playReminderSound(soundType string) {
	data := reminderSoundWAV(soundType)
	go func() {
		const sndSync = 0x0000
		const sndMemory = 0x0004
		const sndNoDefault = 0x0002
		playSound.Call(uintptr(unsafe.Pointer(&data[0])), 0, sndSync|sndMemory|sndNoDefault)
		runtime.KeepAlive(data)
	}()
}
