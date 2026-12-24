import { useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { nav, routes } from '@/lib/nav';

import { meetCopy } from './model';

type Press = { label: string; onPress: () => void };

export type CameraAccessModel = {
  /** The camera can run. False while the permission is not known yet. */
  granted: boolean;
  /** "Camera access is off" (47), or the camera did not start; null while there is nothing to say. */
  off: { title: string; body: string; action: Press; showMyCode: Press } | null;
  /** <CameraView> could not start (web: no camera, or it is in use). */
  failed: () => void;
};

/** The camera's permission for Scan, and what to do without it. */
export function useCameraAccess(): CameraAccessModel {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const requesting = useRef(false);
  const [asked, setAsked] = useState(false);
  const [failed, setFailed] = useState(false);

  // Ask once, on arrival. The answer updates `permission`.
  useEffect(() => {
    if (!permission || permission.granted || requesting.current || !permission.canAskAgain) return;
    requesting.current = true;
    void requestPermission().finally(() => setAsked(true));
  }, [permission, requestPermission]);

  // Back from Settings (Open Settings): read the permission again, so access turned on there
  // shows the camera without leaving Scan.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void getPermission().catch(() => undefined);
    });
    return () => sub.remove();
  }, [getPermission]);

  const granted = permission?.granted === true;
  // Refused for good, or asked once and not granted (a dismissed prompt leaves the status
  // 'undetermined', and Scan would wait for ever).
  const refused = Boolean(permission) && !granted && (asked || permission?.canAskAgain === false);
  const web = Platform.OS === 'web';
  const copy = refused ? (web ? meetCopy.cameraOffWeb : meetCopy.cameraOff) : granted && failed ? meetCopy.cameraFailed : null;

  const act = () => {
    if (!refused) setFailed(false);
    // The browser may show its question again; where it does not, the words say where to look.
    else if (web) void requestPermission();
    else void Linking.openSettings();
  };

  return {
    granted: granted && !failed,
    off: copy && {
      title: copy.title,
      body: copy.body,
      action: { label: copy.action, onPress: act },
      showMyCode: { label: meetCopy.showMyCode, onPress: () => nav.back(routes.meet) },
    },
    failed: () => setFailed(true),
  };
}
