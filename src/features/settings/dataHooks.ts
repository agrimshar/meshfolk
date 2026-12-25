// Privacy and data: the AI helper's switch and "Download my data".
//
// useAiHelper()                The screen: on, set(on), error. The switch moves at once.
// useDownloadData({ onClose }) The popup. `prepare()` asks the server once (5 a day); then `page`
//                              and `file` each hand over one file, as often as wanted. What came is
//                              kept in memory only, and nothing of it stays in the app after.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { dayKey } from '@/components';
import { deviceLocale } from '@/components/calendar';
import { useSession } from '@/features/auth/session';
import type { MyProfile } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queryKeys';

import { exportPage } from './exportPage';
import { downloadCopy, exportFileName, type ExportFormat } from './model';
import { clearSharedFiles, shareFile } from './shareFile';

export function useAiHelper(): { on: boolean; set: (on: boolean) => void; error: string | null } {
  const { userId, profile } = useSession();
  const client = useQueryClient();
  const key = queryKeys.myProfile(userId);
  const change = useMutation({
    mutationFn: (on: boolean) => api.setAiEnabled(on),
    onMutate: async (on) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<MyProfile | null>(key);
      client.setQueryData<MyProfile | null>(key, (p) => (p ? { ...p, ai_enabled: on } : p));
      return before;
    },
    onError: (_error, _on, before) => client.setQueryData(key, before),
    onSuccess: (next) => client.setQueryData(key, next),
  });
  return {
    on: profile?.ai_enabled === true,
    set: (on) => change.mutate(on),
    error: change.error ? errorText(change.error, 'profile') : null,
  };
}

export type DownloadModel = {
  title: string;
  body: string;
  prepare: { label: string; press: () => void; pending: boolean } | null;
  saves: { key: ExportFormat; label: string; press: () => void; pending: boolean }[];
  error: string | null;
};

export function useDownloadData(): DownloadModel {
  useEffect(() => clearSharedFiles, []);
  const data = useMutation({ mutationFn: () => api.exportMyData(), onSuccess: () => haptics.success() });
  const save = useMutation({
    mutationFn: async (format: ExportFormat) => {
      if (!data.data) return;
      const text = format === 'page' ? exportPage(data.data, deviceLocale()) : `${JSON.stringify(data.data, null, 2)}\n`;
      const name = exportFileName(format, dayKey(new Date(data.data.exported_at)));
      await shareFile({ name, text, mimeType: format === 'page' ? 'text/html' : 'application/json' });
    },
  });
  const ready = data.data !== undefined;
  const saving = (format: ExportFormat) => save.isPending && save.variables === format;
  return {
    title: ready ? downloadCopy.readyTitle : downloadCopy.title,
    body: ready ? downloadCopy.readyBody : downloadCopy.body,
    prepare: ready
      ? null
      : { label: downloadCopy.prepare, pending: data.isPending, press: () => (data.isPending ? undefined : data.mutate()) },
    saves: ready
      ? (['page', 'file'] as const).map((format) => ({
          key: format,
          label: downloadCopy[format],
          pending: saving(format),
          press: () => (save.isPending ? undefined : save.mutate(format)),
        }))
      : [],
    error: data.error ? errorText(data.error, 'export') : save.error ? downloadCopy.failed : null,
  };
}
