import CopyResourceButton from 'components/common/CopyResource';
import DeleteWithBinary from 'components/common/DeleteWithBinary';
import { Chip } from '@mui/material';
import { FC, useLayoutEffect } from 'react';
import {
    BooleanField,
    ChipField,
    Datagrid,
    DateField,
    EditButton,
    FieldProps,
    FunctionField,
    NumberField,
    ReferenceArrayField,
    SingleFieldList,
    TextField,
    useListContext,
    useListController,
    useRecordContext,
} from 'react-admin';
import AudioPlayerField from '../common/AudioPlayerField';
import TextDisplayField from './TextDisplayField';
import { useProjectHasMovingAssets } from './AssetPath';

const assetCopyTransform = (data: Record<string, unknown>) => {
  const { created_at, updated_at, file, file_key, ...rest } = data;
  return rest;
};

/** The most rows a page can have here: react-admin's largest choice of
 *  rows per page (5, 10, 25, 50). */
const MOST_ROWS_PER_PAGE = 50;

export const AssetDatagrid = (): JSX.Element | null => {
  const { setPerPage, refetch } = useListController();
  const { perPage } = useListContext();
  const hasMoving = useProjectHasMovingAssets();
  useLayoutEffect(() => {
    setPerPage(10);
    refetch();
  }, []);
  // The Map shares this list's settings and puts every contribution on one
  // page. Back from it, the page size is still the Map's until the 10 above
  // takes effect, a moment later: no rows until then. Drawn, all 2,127 of a
  // project's rows took 5 s, before the list showed its 10 (2026-12-10).
  if (perPage > MOST_ROWS_PER_PAGE) return null;
  return (
    <div>
      <Datagrid optimized bulkActionButtons={<DeleteWithBinary isBulk />} rowClick={false}>
        <TextField source='id' />
        <BooleanField source='submitted' />
        {/* Only in projects that have moving assets (server docs/030). */}
        {hasMoving && <BooleanField source='moving' label='Moving' />}
        {/* Made on the project's test site: shown only there (server docs/021). */}
        <FunctionField
          label='Test'
          sortBy='is_test'
          render={(r: { is_test?: boolean }) =>
            r?.is_test ? <Chip label='Test' size='small' color='warning' variant='outlined' /> : null
          }
        />

        <AssetPreview source='file' label='Media' />
        {/* The name and email a participant chose to give (server docs/023). */}
        <FunctionField
          label='Participant'
          sortBy='contributor_name'
          render={(r: { contributor_name?: string; contributor_email?: string | null }) =>
            r?.contributor_name || r?.contributor_email ? (
              <span title={r.contributor_email ?? undefined}>{r.contributor_name || r.contributor_email}</span>
            ) : null
          }
        />
        {/* Sessions that liked or flagged it (server, 2026-11-13); each vote,
            with when and who, is on the contribution's page. */}
        <NumberField source='likes' label='Likes' />
        <FunctionField
          label='Flags'
          sortBy='flags'
          render={(r: { flags?: number }) =>
            r?.flags ? <Chip label={r.flags} size='small' color='error' /> : 0
          }
        />
        <DateField source='created_at' label='Created' />
        <NumberField source='latitude' options={{ maximumFractionDigits: 8 }} />
        <NumberField
          source='longitude'
          options={{ maximumFractionDigits: 8 }}
        />

        <ReferenceArrayField label='Tags' reference='tags' source='tag_ids'>
          <SingleFieldList>
            <ChipField source='value' />
          </SingleFieldList>
        </ReferenceArrayField>
        <NumberField
          label='Audio Length (s)'
          source='audio_length_sec'
          options={{ maximumFractionDigits: 3 }}
        />
        <EditButton />
        <CopyResourceButton transform={assetCopyTransform} />
        <DeleteWithBinary />
      </Datagrid>
    </div>
  );
};

export default AssetDatagrid;

export const AssetPreview: FC<FieldProps> = () => {
  const record = useRecordContext();
  if (!record?.file) return <span>No File</span>;
  switch (record.media_type) {
    case 'photo':
      return (
        <img
          width='100px'
          height='100px'
          style={{ objectFit: 'contain' }}
          src={record?.file}
        />
      );
    case 'audio':
      return <AudioPlayerField source='file' />;

    case 'text':
      return <TextDisplayField />;

    case 'data':
      return (
        <a href={record.file} target='_blank' rel='noopener noreferrer'>
          JSON
        </a>
      );

    default:
      return <span>{record.media_type} not supported</span>;
  }
};
