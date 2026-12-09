import { Alert, LinearProgress, Stack, Typography } from '@mui/material';
import { useSpeakerUpload } from './speakerUploads';

/** Where this speaker's audio upload has got to, while there is one. */
const SpeakerUploadStatus = ({ speakerId }: { speakerId?: string | number }) => {
  const upload = useSpeakerUpload(speakerId);
  if (!upload) return null;
  const sending = upload.phase === 'sending';
  return (
    <Alert severity='info' sx={{ width: '100%', my: 1 }} icon={false}>
      <Stack spacing={1}>
        <Typography variant='subtitle2'>
          {sending
            ? `Sending the audio file: ${Math.floor(upload.percent)}%`
            : 'Processing the audio on the server'}
        </Typography>
        <LinearProgress
          variant={sending ? 'determinate' : 'indeterminate'}
          value={upload.percent}
        />
        <Typography variant='body2'>
          {sending
            ? 'Keep this tab open until the file is sent.'
            : 'Long files take a few minutes. You can leave this page; the processing carries on.'}
        </Typography>
      </Stack>
    </Alert>
  );
};

export default SpeakerUploadStatus;
