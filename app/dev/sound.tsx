/**
 * Sound Studio (/dev/sound): mounts the exact same unified 6-tab Audio Studio & Mixer
 * accessible from Settings, in standalone mode with direct audio unlock.
 */
import React from 'react';
import { router } from 'expo-router';
import '@/audio/autoBalance';
import { AudioStudio } from '@/components/audio-studio';

export default function SoundStudioRoute() {
  return <AudioStudio standalone onClose={() => router.push('/dev')} />;
}
