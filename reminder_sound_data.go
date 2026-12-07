package main

import (
	"encoding/binary"
	"math"
)

// reminderSoundWAV builds a short two-tone PCM bell in memory. Keeping the
// sound in code makes packaged macOS and Windows builds behave identically and
// avoids relying on the user's system alert sound or a separately copied file.
func reminderSoundWAV(soundType string) []byte {
	const (
		sampleRate = 22050
		duration   = 1.0
	)
	sampleCount := int(sampleRate * duration)
	pcmSize := sampleCount * 2
	data := make([]byte, 44+pcmSize)
	copy(data[0:4], "RIFF")
	binary.LittleEndian.PutUint32(data[4:8], uint32(36+pcmSize))
	copy(data[8:12], "WAVE")
	copy(data[12:16], "fmt ")
	binary.LittleEndian.PutUint32(data[16:20], 16)
	binary.LittleEndian.PutUint16(data[20:22], 1)
	binary.LittleEndian.PutUint16(data[22:24], 1)
	binary.LittleEndian.PutUint32(data[24:28], sampleRate)
	binary.LittleEndian.PutUint32(data[28:32], sampleRate*2)
	binary.LittleEndian.PutUint16(data[32:34], 2)
	binary.LittleEndian.PutUint16(data[34:36], 16)
	copy(data[36:40], "data")
	binary.LittleEndian.PutUint32(data[40:44], uint32(pcmSize))

	for i := 0; i < sampleCount; i++ {
		t := float64(i) / sampleRate
		frequency, gain := reminderTone(soundType, t)
		attack := math.Min(1, t/0.025)
		release := math.Min(1, (duration-t)/0.16)
		envelope := attack * release
		// The second harmonic gives the alert enough presence on laptop speakers.
		wave := math.Sin(2*math.Pi*frequency*t) + .22*math.Sin(4*math.Pi*frequency*t)
		sample := int16(wave * envelope * gain * math.MaxInt16)
		binary.LittleEndian.PutUint16(data[44+i*2:46+i*2], uint16(sample))
	}
	return data
}

func reminderTone(soundType string, t float64) (frequency, gain float64) {
	switch soundType {
	case "gentle":
		if t < .5 {
			return 523.25, .26
		}
		return 659.25, .22
	case "energetic":
		switch {
		case t < .28:
			return 659.25, .38
		case t < .56:
			return 880.0, .40
		default:
			return 1174.66, .36
		}
	default: // clear
		if t < .45 {
			return 784.0, .34
		}
		return 1046.5, .36
	}
}
