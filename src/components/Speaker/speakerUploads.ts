import { useSyncExternalStore } from 'react';
import { XMLHttpRequestWithAuthToken } from 'roundwareDataProvider/tokenAuthProvider';

/**
 * Speaker audio uploads in progress, kept outside any one page.
 *
 * An upload is sent, then the server normalizes and re-encodes it, which on a
 * long file takes minutes. The form showed nothing during that wait, so it
 * looked stuck; uploading again then ran two jobs for the same speaker, and
 * whichever finished last became its audio. Keeping the state here lets the
 * speaker page show it after you leave and come back, and refuse a second
 * upload to the same speaker until the first is done.
 *
 * This only knows about uploads from this browser tab.
 */

export type SpeakerUpload = {
  /** 'sending': the file is on its way; 'processing': the server has it. */
  phase: 'sending' | 'processing';
  /** Percent sent, 0–100. */
  percent: number;
};

const uploads = new Map<string, SpeakerUpload>();
const listeners = new Set<() => void>();

const changed = () => listeners.forEach((l) => l());

const set = (id: string, upload: SpeakerUpload | null) => {
  if (upload) uploads.set(id, upload);
  else uploads.delete(id);
  changed();
};

/** Closing the tab while a file is still being sent would lose it. */
const warnBeforeLeaving = (e: BeforeUnloadEvent) => {
  if ([...uploads.values()].some((u) => u.phase === 'sending')) e.preventDefault();
};
window.addEventListener('beforeunload', warnBeforeLeaving);

export const isUploading = (speakerId: string | number): boolean =>
  uploads.has(String(speakerId));

/** Thrown when this speaker already has an upload in progress. */
export class UploadInProgress extends Error {
  constructor() {
    super(
      "This speaker's audio is still being uploaded. Wait for it to finish before uploading another file."
    );
  }
}

/** Upload a speaker's audio file, tracking it until the server is done. */
export async function uploadSpeakerAudio(
  speakerId: string | number,
  file: File | Blob,
  setAs: string
): Promise<void> {
  const id = String(speakerId);
  if (uploads.has(id)) throw new UploadInProgress();
  set(id, { phase: 'sending', percent: 0 });

  const body = new FormData();
  body.append('file', file);
  body.append('set_as', setAs);
  try {
    await XMLHttpRequestWithAuthToken(
      `${import.meta.env.VITE_SERVER_URL}/api/3/speakers/${id}/upload-audio/`,
      { method: 'POST', body },
      (e) => {
        if (!e.lengthComputable) return;
        const percent = (e.loaded / e.total) * 100;
        set(id, { phase: percent >= 100 ? 'processing' : 'sending', percent });
      }
    );
  } finally {
    set(id, null);
  }
}

/** This speaker's upload in progress, if there is one. */
export function useSpeakerUpload(speakerId: string | number | undefined): SpeakerUpload | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (speakerId == null ? null : uploads.get(String(speakerId)) ?? null)
  );
}
