//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c -fblocks
#cgo LDFLAGS: -framework AppKit
#include <AppKit/AppKit.h>

static NSSound *activeReminderSound = nil;

static void playReminderWAV(const void *bytes, int length) {
    NSData *data = [NSData dataWithBytes:bytes length:(NSUInteger)length];
    [data retain];
    dispatch_async(dispatch_get_main_queue(), ^{
        if (activeReminderSound != nil) {
            [activeReminderSound stop];
            [activeReminderSound release];
        }
        activeReminderSound = [[NSSound alloc] initWithData:data];
        [data release];
        [activeReminderSound setVolume:0.9];
        [activeReminderSound play];
    });
}
*/
import "C"

import "unsafe"

func playReminderSound(soundType string) {
	data := reminderSoundWAV(soundType)
	C.playReminderWAV(unsafe.Pointer(&data[0]), C.int(len(data)))
}
