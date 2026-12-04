import { LinearProgress, Stack, Typography } from '@mui/material';
import ColorPicker from 'components/common/ColorPicker';
import DualListReferenceInput from 'components/common/DualListReferenceInput';
import FileDownloadButton from 'components/common/FileDownloadButton';
import FormToolbar from 'components/common/FormToolbar';
import { showsSpeakerHierarchy, showsSpeakerVariants } from 'config/fieldVisibility';
import { useProjects } from 'context/ProjectsContext';
import { useSpeakers } from 'context/SpeakersContext';
import useBoolean from 'hooks/useBoolean';
import { useProjectPalette } from 'hooks/useProjectPalette';
import { useRef, useState } from 'react';
import {
    BooleanInput,
    Create,
    DateTimeInput,
    Edit,
    maxLength,
    NumberInput,
    RaRecord,
    ReferenceInput,
    SelectInput,
    SimpleForm,
    SimpleFormProps,
    TextInput,
    useCreate,
    useNotify,
    useRecordContext,
    useRefresh,
    useUpdate,
} from 'react-admin';
import { RecordParticipant } from '../../pages/Participants';
import { Navigate, useParams } from 'react-router-dom';
import { useWatch } from 'react-hook-form';
import { apiFetcher } from 'roundwareDataProvider/tokenAuthProvider';
import AgreementField from 'components/common/AgreementField';
import SpeakerAudioControls from './SpeakerAudioControls';
import SpeakerShapeInput from './SpeakerShapeInput';
import VariantAudioControls from './VariantAudioControls';

/** Plays everywhere (server docs/027): at its max volume, wherever the
 *  listener is — for a project available anywhere. */
const GlobalInput = () => (
  <BooleanInput
    source='is_global'
    label='Plays everywhere'
    fullWidth
    helperText="Heard everywhere at its max volume, with no area or fade — for a project available anywhere. A shape it has is kept, for switching back. Nowhere is out of range while it's active."
  />
);

/** Its area and fade: only for a speaker that doesn't play everywhere. */
const WhenLocal = ({ children }: { children: React.ReactNode }) => {
  const isGlobal = useWatch({ name: 'is_global' });
  return isGlobal ? null : <>{children}</>;
};

// Validation function for hex colors
const validateHexColor = (value: string) => {
  if (!value) return undefined;
  const hexPattern = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/;
  if (!hexPattern.test(value)) {
    return 'Invalid hex color format. Use 6 or 8 character hex (e.g., #0000FF or #0000FF80)';
  }
  return undefined;
};

export const SpeakerEdit = (): JSX.Element => {
  const { selectedProject } = useProjects();
  // Empty colors follow the project's Accent color (server docs/015).
  const palette = useProjectPalette(selectedProject?.id);
  const showHierarchy = showsSpeakerHierarchy(selectedProject);
  const { fetchData } = useSpeakers();
  const { id: speakerId } = useParams<{ id: string }>();

  // Capture the raw file and set_as before transform strips them
  const pendingFileRef = useRef<File | Blob | null>(null);
  const pendingSetAsRef = useRef<string>("uri");

  const extractRawFile = (data: RaRecord) => {
    if (data?.file?.rawFile instanceof File || data?.file?.rawFile instanceof Blob) {
      pendingFileRef.current = data.file.rawFile;
    } else {
      pendingFileRef.current = null;
    }
    pendingSetAsRef.current = data?.set_as || "uri";
  };

  const transform = (record: RaRecord) => {
    extractRawFile(record);
    // Work with a mutable copy so TypeScript allows deleting required keys
    const data: Record<string, any> = { ...record };
    // Always strip file from JSON body — upload goes via separate endpoint
    delete data.file;
    // The addresses are saved as typed. Only with a file to upload are they
    // left out: the upload (below, first) sets them, and the form's old ones
    // would overwrite it. They were always left out, so a File URI or Backup
    // URI edited by hand looked saved and wasn't (2026-12-01).
    if (pendingFileRef.current) {
      delete data.uri;
      delete data.backup_uri;
    }
    delete data.set_as;

    // Edited on the map (SpeakerShapesControl), which saves them itself;
    // the borders are worked out from the shape.
    delete data.shape;
    delete data.attenuation_border;
    delete data.boundary;

    // Strip fields the server doesn't accept on PATCH
    delete data.id;
    delete data.project_id;
    // parents / children are saved: the server takes them since 2026-10-16.
    delete data.created_at;
    delete data.updated_at;
    delete data.variant_uris;
    delete data.varianturis;

    return data as RaRecord;
  };

  const refresh = useRefresh();
  const notify = useNotify();

  const [progress, setProgress] = useState(0);
  const [update] = useUpdate();

  const success = useBoolean();
  const save: SimpleFormProps[`onSubmit`] = async (values: any) => {
    values = transform(values as RaRecord);
    try {
      // Upload audio file FIRST so the server has the new uri before
      // the data provider refetches and caches the speaker after PATCH.
      if (pendingFileRef.current) {
        setProgress(50);
        const formData = new FormData();
        formData.append('file', pendingFileRef.current);
        formData.append('set_as', pendingSetAsRef.current);
        try {
          await apiFetcher(`/speakers/${speakerId}/upload-audio/`, {
            method: 'POST',
            body: formData,
          });
        } catch (e) {
          console.error('Speaker audio upload failed', e);
          notify('Audio upload failed', { type: 'warning' });
        }
        pendingFileRef.current = null;
      }

      // PATCH speaker metadata — the data provider will refetch after this,
      // picking up the uri set by the upload above.
      await update(
        `speakers`,
        {
          data: values,
          previousData: values,
          id: speakerId,
        },
        {
          returnPromise: true,
          mutationMode: 'pessimistic',
          onSuccess: () => {
            fetchData();
            refresh();
            success.setTrue();
          },
        }
      );
    } catch (e) {
      notify(`Something went wrong!`, {
        type: 'error',
      });
    } finally {
      setProgress(0);
    }
  };

  if (success.value)
    return <Navigate to={`/project/${selectedProject?.id}/speakers`} />;
  return (
    <Edit>
      <SimpleForm
        reValidateMode='onBlur'
        warnWhenUnsavedChanges
        onSubmit={save}
      >
        <TextInput source='id' fullWidth InputProps={{ readOnly: true }} />
        {/* A loop: the participant who recorded it (looping mode). */}
        <RecordParticipant label='Recorded by' />
        <AgreementField resource='speakers' />
        <BooleanInput source='is_active' fullWidth />
        <GlobalInput />
        {/* 'code' in the API: a speaker's name, for the team only. */}
        <TextInput source='code' label='Name' helperText="For you to tell speakers apart (up to 10 characters). Listeners don't see it." fullWidth validate={maxLength(10)} />
        <SpeakerAudioControls />
        <FileDownloadButton source='uri' />
        <TextInput source='uri' fullWidth />
        <TextInput source='backup_uri' fullWidth />

        {showsSpeakerVariants(selectedProject) && <VariantAudioControls />}

        <WhenLocal>
          <NumberInput
            source='attenuation_distance'
            required
            fullWidth
            min={0}
            step={1}
            helperText="Meters (positive integers only)"
          />
        </WhenLocal>

        <ColorPicker
          source='fill_color'
          label='Fill Color'
          fullWidth
          helperText="Leave empty to use the project's Accent color, or a 6/8-character hex (e.g. #0000FF80)"
          defaultValue=''
          emptyColor={palette?.primary ?? '#5B8ED6'}
          validate={validateHexColor}
        />

        <ColorPicker
          source='border_color'
          label='Border Color'
          fullWidth
          helperText="Leave empty to match the fill, or a 6/8-character hex (e.g. #0000FF)"
          defaultValue=''
          emptyColor={palette?.primary ?? '#5B8ED6'}
          validate={validateHexColor}
        />

        <ReferenceInput
          source='project_id'
          defaultValue={selectedProject?.id}
          reference='projects'
        >
          <SelectInput optionText='name' fullWidth />
        </ReferenceInput>

        {showHierarchy && (
          <>
            <DualListReferenceInput
              reference='speakers'
              source='parents'
              label='Parents'
              optionText='code'
              filter={{ project_id: selectedProject?.id }}
            />

            {/* children */}
            <DualListReferenceInput
              reference='speakers'
              source='children'
              label='Children'
              optionText='code'
              filter={{ project_id: selectedProject?.id }}
            />
          </>
        )}

        <Stack spacing={2} sx={{ mt: 2 }}>
          <DateTimeInput source='created_at' fullWidth InputProps={{ readOnly: true }} />
          <DateTimeInput source='updated_at' fullWidth InputProps={{ readOnly: true }} />
        </Stack>

        {progress > 0 && (
          <Stack sx={{ width: '100%' }}>
            <Typography variant='subtitle2'>
              Upload Progress: {progress.toFixed(2)} %{' '}
            </Typography>
            <LinearProgress
              sx={{ width: '100%' }}
              variant={progress == 100 ? `indeterminate` : 'determinate'}
              value={parseFloat(progress.toFixed(2))}
            />
          </Stack>
        )}
      </SimpleForm>
    </Edit>
  );
};

export const SpeakerCreate = (): JSX.Element => {
  const { selectedProject } = useProjects();
  // Empty colors follow the project's Accent color (server docs/015).
  const palette = useProjectPalette(selectedProject?.id);
  const showHierarchy = showsSpeakerHierarchy(selectedProject);
  const { fetchData, setSelectedSpeaker, addToNewlyCreatedSpeakers } =
    useSpeakers();
  // Capture the raw file and set_as before transform strips them
  const pendingFileRef = useRef<File | Blob | null>(null);
  const pendingSetAsRef = useRef<string>("uri");

  const extractRawFile = (data: RaRecord) => {
    if (data?.file?.rawFile instanceof File || data?.file?.rawFile instanceof Blob) {
      pendingFileRef.current = data.file.rawFile;
    } else {
      pendingFileRef.current = null;
    }
    pendingSetAsRef.current = data?.set_as || "uri";
  };

  const transform = (data: RaRecord) => {
    extractRawFile(data);
    data.project_id = selectedProject?.id;
    // Always strip file from JSON body — upload goes via separate endpoint
    delete data.file;
    delete data.set_as;
    // Strip fields the server doesn't accept on POST
    delete data.parents;
    delete data.children;
    delete data.varianturis;
    return data;
  };

  const refresh = useRefresh();

  const [create] = useCreate();
  const [progress, setProgress] = useState(0);
  const notify = useNotify();
  const success = useBoolean();

  const save: SimpleFormProps[`onSubmit`] = async (values: any) => {
    values = transform(values as RaRecord);
    try {
      await create(
        `speakers`,
        {
          data: values,
        },
        {
          returnPromise: true,

          onSuccess: async (data) => {
            // Upload audio file via dedicated endpoint if one was selected
            if (pendingFileRef.current) {
              setProgress(50);
              const formData = new FormData();
              formData.append('file', pendingFileRef.current);
              formData.append('set_as', pendingSetAsRef.current);
              try {
                await apiFetcher(`/speakers/${data.id}/upload-audio/`, {
                  method: 'POST',
                  body: formData,
                });
              } catch (e) {
                console.error('Speaker audio upload failed', e);
                notify('Audio upload failed', { type: 'warning' });
              }
              pendingFileRef.current = null;
            }
            await fetchData();
            setSelectedSpeaker(parseInt(data.id.toString()));
            success.setTrue();
            refresh();
            addToNewlyCreatedSpeakers(data.id);
          },
        }
      );
    } catch (e) {
      notify(`Something went wrong!`, {
        type: 'error',
      });
    } finally {
      setProgress(0);
    }
  };

  if (success.value)
    return <Navigate to={`/project/${selectedProject?.id}/speakers`} />;
  return (
    <Create redirect={false}>
      <SimpleForm
        warnWhenUnsavedChanges
        onSubmit={save}
        toolbar={<FormToolbar />}
        reValidateMode='onBlur'
      >
        {/* defaultValue: defaultChecked did nothing, so the box started
            off and a speaker made here was saved inactive unless ticked. */}
        <BooleanInput source='is_active' fullWidth defaultValue={true} />
        <TextInput source='code' label='Name' helperText="For you to tell speakers apart (up to 10 characters). Listeners don't see it." validate={maxLength(10)} fullWidth required />
        <GlobalInput />

        <WhenLocal>
          <SpeakerShapeInput />
        </WhenLocal>

        <SpeakerAudioControls />
        {showsSpeakerVariants(selectedProject) && <VariantAudioControls />}
        <WhenLocal>
          <NumberInput
            source='attenuation_distance'
            fullWidth
            helperText='Meters'
          />
        </WhenLocal>

        <ColorPicker
          source='fill_color'
          label='Fill Color'
          fullWidth
          helperText="Leave empty to use the project's Accent color, or a 6/8-character hex (e.g. #0000FF80)"
          defaultValue=''
          emptyColor={palette?.primary ?? '#5B8ED6'}
          validate={validateHexColor}
        />

        <ColorPicker
          source='border_color'
          label='Border Color'
          fullWidth
          helperText="Leave empty to match the fill, or a 6/8-character hex (e.g. #0000FF)"
          defaultValue=''
          emptyColor={palette?.primary ?? '#5B8ED6'}
          validate={validateHexColor}
        />

        {/* Gated in config/fieldVisibility.ts, not here. */}
        {showHierarchy && (
          <>
            <DualListReferenceInput
              reference='speakers'
              source='parents'
              label='Parents'
              optionText='code'
              filter={{ project_id: selectedProject?.id }}
            />

            <DualListReferenceInput
              reference='speakers'
              source='children'
              label='Children'
              optionText='code'
              filter={{ project_id: selectedProject?.id }}
            />
          </>
        )}

        {progress > 0 && (
          <Stack sx={{ width: '100%' }}>
            <Typography variant='subtitle2'>
              {progress == 100
                ? `Processing...`
                : `Upload Progress: ${progress.toFixed(2)} %`}
            </Typography>
            <LinearProgress
              sx={{ width: '100%' }}
              variant={progress == 100 ? `indeterminate` : 'determinate'}
              value={parseFloat(progress.toFixed(2))}
            />
          </Stack>
        )}
      </SimpleForm>
    </Create>
  );
};
