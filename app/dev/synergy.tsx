import React from 'react';
import { router } from 'expo-router';
import SynergyGraphStudio from '@/adventure/components/SynergyGraphStudio';

export default function DevSynergyRoute() {
  return (
    <SynergyGraphStudio
      onBack={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/dev');
        }
      }}
    />
  );
}
