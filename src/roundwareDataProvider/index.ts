import { isEqual } from 'lodash';
import { stringify } from 'query-string';
import {
    CreateParams,
    CreateResult,
    DataProvider,
    DeleteManyParams,
    DeleteManyResult,
    DeleteParams,
    DeleteResult,
    fetchUtils,
    FilterPayload,
    GetListParams,
    GetListResult,
    GetManyParams,
    GetManyReferenceParams,
    GetManyReferenceResult,
    GetManyResult,
    GetOneParams,
    GetOneResult,
    Identifier,
    PaginationPayload,
    RaRecord,
    SortPayload,
    UpdateManyParams,
    UpdateManyResult,
    UpdateParams,
    UpdateResult,
} from 'react-admin';
import { XMLHttpRequestWithAuthToken } from './tokenAuthProvider';

const getPaginationQuery = (pagination: PaginationPayload) => {
  if (pagination.page === 0) return {};
  return {
    page: pagination.page,
    page_size: pagination.perPage,
    paginate: true,
  };
};

const getFilterQuery = (filter: FilterPayload) => {
  const { q: search, ...otherSearchParams } = filter;
  return {
    ...otherSearchParams,
    search,
  };
};

/** A record's text for a `contains_` filter. `filename` is the stored
 *  file's name, from its address (v3 has `file`, not v2's `filename`; a v2
 *  project's own file names are kept in it). A field a record lacks is ''. */
const searchable = (d: RaRecord, key: string): string => {
  if (key === 'filename') {
    const file = typeof d.file === 'string' ? d.file : '';
    const name = file.split(/[?#]/)[0].split('/').pop() ?? '';
    try {
      return decodeURIComponent(name);
    } catch {
      return name;
    }
  }
  const value = d[key];
  return value == null ? '' : String(value);
};

/** A record's value for a `__gte`/`__lte` filter. `created`, `updated`
 *  and `recorded` are v2's names, which the server still takes; v3's
 *  records have `created_at`, `updated_at` and `recorded_at`. */
const fieldValue = (d: RaRecord, field: string): any =>
  field in d || !['created', 'updated', 'recorded'].includes(field) ? d[field] : d[`${field}_at`];

/** Dates compared as moments, not as text: the date picker's
 *  `…T10:00:00.000Z` and the server's `…T10:00:00.123+00:00` sort wrong as
 *  strings. */
const comparable = (value: unknown): any =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? new Date(value).getTime() : value;

export const getOrderingQuery = (sort: SortPayload) => {
  const { field, order } = sort;
  return {
    ordering: `${order === 'ASC' ? '' : '-'}${field}`,
  };
};

/**
 *
 *
 * @export
 * @class RoundwareDataProvider
 * @implements {DataProvider}
 */
export class RoundwareDataProvider implements DataProvider {
  apiUrl: string;
  httpClient: typeof fetchUtils.fetchJson;
  paginateAllByDefault: boolean;

  cachedProjectData = new Map<number, Map<string, RaRecord[]>>();
  currentProjectId = 0;

  revalidatingResources: string[] = [];

  // Lists are served from the cache above, which used to be refetched only
  // by a full page reload (or the header's refresh button): a contribution
  // made in the web app never appeared in the admin's lists. Now a cached
  // list older than FRESH_MS is refetched in the background whenever it is
  // shown, and listeners (AutoRefresh in the layout) re-render when it
  // changed. The window keeps that re-render from fetching yet again.
  static FRESH_MS = 10_000;
  private fetchedAt = new Map<string, number>();
  private changeListeners = new Set<() => void>();

  // One request per URL at a time. Opening a project, several parts of the
  // admin each asked for the same whole list before the first came back,
  // and each went to the network: five identical requests for 1,615
  // contributions within seconds, which used up the API's database
  // connections while the database was busy (Sentry, 2026-10-19). Callers
  // asking for a URL already on its way share that request.
  private inflight = new Map<string, Promise<{ json: any }>>();

  private fetchShared(url: string): Promise<{ json: any }> {
    // Shared only under the same sign-in: a request sent before signing in
    // (or as someone else) must not answer one sent after.
    const key = `${localStorage.getItem("access_token") ?? ""} ${localStorage.getItem("tenant_slug") ?? ""} ${url}`;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const request = this.httpClient(url).finally(() => this.inflight.delete(key));
    this.inflight.set(key, request);
    return request;
  }

  private freshKey(resource: string, projectId?: number) {
    return `${projectId ?? this.currentProjectId}:${resource}`;
  }

  /** Called whenever a background refetch finds a list has changed. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /** Treat every cached list as stale, e.g. when the tab regains focus. */
  markAllStale() {
    this.fetchedAt.clear();
  }

  private revalidateInBackground(resource: string, params: GetListParams) {
    const key = this.freshKey(resource, params.filter?.project_id);
    const last = this.fetchedAt.get(key) ?? 0;
    if (Date.now() - last < RoundwareDataProvider.FRESH_MS) return;
    if (this.revalidatingResources.includes(resource)) return;
    const before = this.getResource(resource, params.filter?.project_id);
    // The whole list for the project, as the cache holds it.
    const { project_id, session_id } = params.filter ?? {};
    this.getList(resource, { ...params, filter: { project_id, session_id } }, true)
      .then(() => {
        const after = this.getResource(resource, params.filter?.project_id);
        if (!isEqual(before, after)) this.changeListeners.forEach((l) => l());
      })
      .catch(() => undefined); // the cached copy stays; the next visit retries
  }

  checkProjectAccess = (project_id: number | undefined) => {
    const ids = import.meta.env.VITE_INCLUDE_PROJECT_IDS;

    if (ids === 'all' || typeof project_id == 'undefined') {
      return;
    }

    const projectIdsArray = (ids || '')?.split(',');

    if (
      !projectIdsArray.some((id: string | number) => id.toString() === project_id.toString())
    ) {
      throw new Error(`Access Denied`);
    }
  };

  constructor(
    apiUrl: string,
    httpClient = fetchUtils.fetchJson,
    paginateAllByDefault = false
  ) {
    this.apiUrl = apiUrl;
    this.httpClient = httpClient;
    this.paginateAllByDefault = paginateAllByDefault;
  }

  getResource(resource: string, projectId: number = this.currentProjectId) {
    const resources = this.cachedProjectData.get(projectId);
    if (!resources) return;
    return resources.get(resource);
  }

  setResourse(
    resource: string,
    data: RaRecord[],
    projectId: number = this.currentProjectId
  ) {
    // don't cache projects
    if ([`projects`].includes(resource)) return;
    let resources = this.cachedProjectData.get(projectId);
    if (!resources) resources = new Map<string, RaRecord[]>();
    resources.set(resource, data);
    this.cachedProjectData.set(projectId, resources);
  }

  /**
   *
   */
  async getList<RecordType extends RaRecord = RaRecord>(
    resource: string,
    params: GetListParams,
    /** revalidates cache */
    revalidate = false
  ): Promise<GetListResult<RecordType>> {
    const { project_id, session_id, ...filters } = params.filter;

    this.checkProjectAccess(project_id);

    /** get url query */
    const effectiveProjectId = project_id || this.currentProjectId || undefined;
    const query = {
      ...getFilterQuery({
        // Don't send project_id when listing projects themselves or when it's falsy
        ...(resource !== 'projects' && effectiveProjectId ? { project_id: effectiveProjectId } : {}),
        session_id,
        admin: 1,
        // other filters;
        ...filters,
      }),
      // No server-side ordering: lists are sorted here, below, whenever a
      // sort is asked for, so the same list in another order is the same
      // request and can be shared (fetchShared).
      // ...(paginate && getPaginationQuery(params.pagination)),
    };

    /** generate url */
    const url = `${this.apiUrl}/${resource}/?${stringify(query)}`;

    /** data to be returned */
    let json: RaRecord[] = [];

    /** get resource from cached for that partifular project & sort by id */
    const getFromCache = () => {
      json = [
        ...(this.getResource(resource, params.filter.project_id) || []),
      ].sort((a, b) => (a.id > b.id ? 1 : -1));
    };

    const getFromNetwork = async () => {
      /** add to revalidaitng resources array
       *  to avoid getting from network again if already happening
       */
      this.revalidatingResources.push(resource);
      /** get with query params for now to send response quickly, but we will fetch again without any filters  after this */
      try {
        ({ json } = await this.fetchShared(url));
      } finally {
        // Even when it failed: left in, the list was never revalidated again.
        this.revalidatingResources = this.revalidatingResources.filter((r) => r !== resource);
      }
      json = this.normalizeApiResponse(json);

      /** save in cache */
      this.setResourse(resource, json, params.filter.project_id);
      this.fetchedAt.set(this.freshKey(resource, params.filter.project_id), Date.now());

      // above code we might have fetched with filter;
      // below code we fetch without filter and save it;
      // should happen async
      if (Object.values(params.filter).length > 0) {
        // get without filter
        const refetchProjectId = params.filter.project_id || this.currentProjectId || undefined;
        const newQuery = {
          ...getFilterQuery({
            ...(resource !== 'projects' && refetchProjectId ? { project_id: refetchProjectId } : {}),
            session_id: params.filter.session_id,
            admin: 1,
            // not other filters;
          }),
        };
        const newUrl = `${this.apiUrl}/${resource}/?${stringify(newQuery)}`;
        // The same request again when there were no other filters (only the
        // project): what just came back is already the whole list.
        if (newUrl === url) return;

        this.fetchShared(newUrl).then(
          ({ json: newJson }: { json: RaRecord[] }) => {
            const normalizedJson = this.normalizeApiResponse(newJson);
            // save in cache
            this.setResourse(
              resource,
              normalizedJson,
              params.filter.project_id
            );
          }
        );
      }
    };

    /** if revalidate passed and not already revalidating */
    if (revalidate && !this.revalidatingResources.includes(resource)) {
      await getFromNetwork();
    } else if (
      /** if available in cache */
      this.getResource(resource, params.filter.project_id)?.length
    ) {
      getFromCache();
      // Shown at once from the cache; brought up to date behind it.
      this.revalidateInBackground(resource, params);
      /** cache not available get from network */
    } else {
      await getFromNetwork();
    }

    /** resources from cache not filtered, do filtering client side */
    if (Object.keys(filters).length > 0) {
      Object.keys(filters).forEach((filter) => {
        const start_time_key =
          resource == `sessions` ? `starttime` : `start_time`;

        if (filter === 'start_time_gte') {
          json = json.filter(
            (d) => new Date(d[start_time_key]) >= new Date(filters[filter])
          );
        } else if (filter === 'start_time_lte') {
          json = json.filter(
            (d) => new Date(d[start_time_key]) <= new Date(filters[filter])
          );
        } else if (filter === 'created_gte') {
          json = json.filter(
            (d) => new Date(d.created) >= new Date(filters[filter])
          );
        } else if (filter === 'created_lte') {
          json = json.filter(
            (d) => new Date(d.created) <= new Date(filters[filter])
          );
        } else if (filter === 'tag_ids') {
          json = json.filter((d) =>
            filters[filter].every((t: number) => d.tag_ids.includes(t))
          );
        } else if (filter === 'search_str') {
          json = json.filter((d) => {
            if (resource == 'users') {
              // search in username, first_name, last_name, email
              const searchStr = filters[filter].toLowerCase();
              const searchIn = [d.username, d.first_name, d.last_name, d.email]
                .join(' ')
                .toLowerCase();
              return searchIn.includes(searchStr);
            }
            return true;
          });
        } else if (filter === 'has_contact') {
          // Contributions whose participant gave a name or email (server docs/023).
          json = json.filter(
            (d) => !!(d.contributor_name || d.contributor_email) === !!filters[filter]
          );
        } else if (filter === 'flagged') {
          // Flagged by anyone in the app (server, 2026-11-13).
          json = json.filter((d) => (d.flags ?? 0) > 0 === !!filters[filter]);
        } else if (filter.startsWith(`contains_`)) {
          const keysToCheck = filter.slice(9).split(`+`);
          const filterValue = String(filters[filter] ?? '').toLowerCase();
          json = json.filter((d) => {
            return keysToCheck.some((key) =>
              searchable(d, key).toLowerCase().includes(filterValue)
            );
          });
        } else {
          // default
          if (filter.slice(-5) == '__gte') {
            json = json.filter(
              (d) =>
                comparable(fieldValue(d, filter.slice(0, -5))) >= comparable(filters[filter])
            );
          } else if (filter.slice(-5) == '__lte') {
            json = json.filter(
              (d) =>
                comparable(fieldValue(d, filter.slice(0, -5))) <= comparable(filters[filter])
            );
          } else {
            json = json.filter((d) => d[filter] == filters[filter]);
          }
        }
      });
    }

    /** do sorting client side, resources from cache can't be sorted */
    if (params?.sort?.field) {
      const { field, order } = params.sort;
      json = json.sort((a, b) => {
        let bool = false;
        if (order == 'ASC') {
          a[field] > b[field] ? (bool = true) : (bool = false);
        } else a[field] > b[field] ? (bool = false) : (bool = true);
        if (bool) return 1;
        return -1;
      });
    }

    /** do pagination client side, resources from cache can't be paginated */
    const total = json.length;
    const { page, perPage } = params?.pagination ?? { page: 0, perPage: 0 };

    /** if page 0 and perPage 0 then understand that client doesn't want pagination */
    if (page > 0 && perPage > 0) {
      const start = page * perPage - perPage;
      const end = start + perPage;
      json = json.slice(start, end);
    }

    return {
      data: json as RecordType[],
      total: total,
    };
  }

  normalizeApiResponse(data: RaRecord[] | { results: RaRecord[] }) {
    return Array.isArray(data) ? data : data.results;
  }

  /** returns from cache if available else does new network req */
  async getOne<RecordType extends RaRecord>(
    resource: string,
    { id, ...query }: GetOneParams
  ): Promise<GetOneResult<RecordType>> {
    const data = await this.getOneJson(resource, id, { admin: 1, ...query });
    if (!data) throw new Error(`Not Found`);

    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    return {
      data,
    } as {
      data: RecordType;
    };
  }

  async getMany<RecordType extends RaRecord>(
    resource: string,
    params: GetManyParams
  ): Promise<GetManyResult<RecordType>> {
    return Promise.all(
      params.ids.map((id) => this.getOneJson(resource, id))
    ).then((data) => ({ data })) as Promise<GetManyResult<RecordType>>;
  }

  async getManyReference<RecordType extends RaRecord>(
    resource: string,
    params: GetManyReferenceParams,
    paginate = false
  ): Promise<GetManyReferenceResult<RecordType>> {
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    const query = {
      ...getFilterQuery(params.filter),
      ...(paginate && getPaginationQuery(params.pagination)),
      ...getOrderingQuery(params.sort),
      [params.target]: params.id,
    };

    const url = `${this.apiUrl}/${resource}/?${stringify(query)}`;

    const { json } = await this.httpClient(url);
    return {
      data: paginate ? json.results : json,
      total: paginate ? json.count : json?.length,
    };
  }

  async update<RecordType extends RaRecord>(
    resource: string,
    params: UpdateParams
  ): Promise<UpdateResult<RecordType>> {
    /** determine if any of the field has File type of data
     *  in that case we need to send form-data req
     */
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    const needsFormData = Object.values(params?.data)?.some(
      (v) => v instanceof File || v instanceof Blob
    );

    /** generate form data type of object */
    if (needsFormData) {
      params.data = this.getFormData(params.data as RaRecord);
    }

    const client = needsFormData
      ? XMLHttpRequestWithAuthToken
      : this.httpClient;
    /** dynamiclly remove application/json header in case of formdata */
    await client(
      `${this.apiUrl}/${resource}/${params.id}/`,
      {
        method: 'PATCH',
        body:
          params.data instanceof FormData
            ? params.data
            : JSON.stringify(params.data),
        ...(needsFormData && {
          headers: new Headers({}),
        }),
      },
      params?.meta?.onProgress
    );

    /** make new request for latest object */
    const newData = await this.getOneJson(
      resource,
      params.id,
      {
        admin: 1,
      },
      true
    );

    /** discard previous record from cache */
    const newList = this.getResource(resource, this.currentProjectId)?.filter(
      (r) => r.id != params.id
    );

    /** push newly fetched record to cache */
    if (Array.isArray(newList)) {
      newList.push(newData as RaRecord);
      this.setResourse(resource, newList, this.currentProjectId);
    } else {
      /** list not available yet then do a new req */
      this.getList(
        resource,
        {
          filter: {},
          sort: {
            field: 'id',
            order: 'ASC',
          },
          pagination: {
            page: 0,
            perPage: 0,
          },
        },
        true
      );
    }
    return { data: newData } as {
      data: RecordType;
    };
  }

  async updateMany(
    resource: string,
    params: UpdateManyParams
  ): Promise<UpdateManyResult> {
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    return Promise.all(
      params.ids.map((id) =>
        this.httpClient(`${this.apiUrl}/${resource}/${id}/`, {
          method: 'PATCH',
          body: JSON.stringify(params.data),
        })
      )
    ).then((responses) => ({
      data: responses.map(({ json }) => json.id),
    }));
  }
  async create<RecordType extends RaRecord>(
    resource: string,
    params: CreateParams
  ): Promise<CreateResult<RecordType>> {
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    params.data.project_id = this.currentProjectId;
    // POST /assets/ takes only a form (it carries the file). A contribution
    // sent without one went as JSON and was refused for a missing project.
    const needsFormData =
      resource === 'assets' ||
      Object.values(params?.data)?.some((v) => v instanceof File || v instanceof Blob);
    if (needsFormData) {
      params.data = this.getFormData(params.data as RaRecord) as any;
    }
    const client = needsFormData
      ? XMLHttpRequestWithAuthToken
      : this.httpClient;
    const result = await client(
      `${this.apiUrl}/${resource}/`,
      {
        method: 'POST',
        body:
          params.data instanceof FormData
            ? params.data
            : JSON.stringify(params.data),
        ...(needsFormData && {
          headers: new Headers({}),
        }),
      },
      params?.meta?.onProgress
    );
    const json = result.json;

    /** make new request for latest object with admin params
     *  getOneJson already adds the record to the internal cache,
     *  so no extra push is needed here. */
    await this.getOneJson(
      resource,
      json.id,
      {
        admin: 1,
      },
      true
    );

    return {
      data: { ...json },
    };
  }
  async delete<RecordType extends RaRecord>(
    resource: string,
    params: DeleteParams
  ): Promise<DeleteResult<RecordType>> {
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    return this.httpClient(
      `${this.apiUrl}/${resource}/${params.id}/?${stringify(params.meta)}`,
      {
        method: 'DELETE',
      }
    ).then(() => {
      let list = this.getResource(resource, this.currentProjectId);
      list = list?.filter((r) => r.id != params.id);
      this.setResourse(resource, list || [], this.currentProjectId);
      return { data: params.previousData };
    });
  }
  async deleteMany(
    resource: string,
    params: DeleteManyParams
  ): Promise<DeleteManyResult> {
    const project_id = this.currentProjectId;
    this.checkProjectAccess(project_id);

    // One at a time. Sent all at once, the deletes raced each other over rows
    // they share — an asset and its attachment, a file two assets use — and
    // some failed. A failure doesn't stop the rest; it's reported at the end.
    const deleted: Identifier[] = [];
    const failed: Identifier[] = [];
    for (const id of params.ids) {
      try {
        await this.httpClient(
          `${this.apiUrl}/${resource}/${id}/?${stringify(params.meta)}`,
          { method: 'DELETE' }
        );
        deleted.push(id);
      } catch {
        failed.push(id);
      }
    }

    let list = this.getResource(resource);
    if (Array.isArray(list)) {
      // Drop the deleted records. This filter used to lack the `!`, so a
      // bulk delete left the cache holding *only* the records just deleted.
      list = list.filter((r) => !deleted.includes(r.id));
      this.setResourse(resource, list, this.currentProjectId);
    }
    if (failed.length) {
      throw new Error(
        `${deleted.length} deleted; ${failed.length} could not be deleted (${failed.join(', ')})`
      );
    }
    return { data: deleted };
  }

  getOneJson = async (
    resource: string,
    id: Identifier,
    filterQuery: FilterPayload = {},
    revalidate = false
  ): Promise<RaRecord | undefined> => {
    // always revalidate for these resources
    if ([`projects`].includes(resource)) {
      revalidate = true;
    }

    // check if resource is already in cache
    // if yes then return it
    if (!revalidate && this.getResource(resource)?.some((d) => d.id == id)) {
      return this.getResource(resource)?.find((d) => d.id == id);
    }

    //  not in cache; fetch it;

    // resources which require session_id
    if ([`projects`].includes(resource)) {
      filterQuery = {
        ...filterQuery,
        session_id: 1,
        admin: 1,
      };
    }

    // fetch results
    const results: RaRecord = await this.httpClient(
      `${this.apiUrl}/${resource}/${id}/?${stringify(
        getFilterQuery(filterQuery)
      )}`
    ).then((response) => response.json);

    // save in cache;

    let resourceArray = this.getResource(resource, this.currentProjectId);

    if (!resourceArray?.length) {
      this.getList(
        resource,
        {
          filter: {},
          pagination: {
            page: 0,
            perPage: 0,
          },
          sort: {
            field: 'id',
            order: 'ASC',
          },
        },
        true
      );
    } else {
      // remove old copy from cache;
      resourceArray = resourceArray.filter((r) => r.id != results.id);
      // save latest copy in cache;
      resourceArray.push(results);
      // sort by id
      resourceArray.sort((a, b) => (a.id > b.id ? 1 : -1));
      // save in cache;
      this.setResourse(resource, resourceArray, this.currentProjectId);
    }

    return results;
  };

  getFormData(object: RaRecord) {
    return this.objectToFormData(object);
  }

  objectToFormData(
    obj: Record<string, unknown>,
    rootName?: string,
    ignoreList?: string[]
  ) {
    const formData = new FormData();

    function appendFormData(
      data: Record<string, unknown> | string | unknown | File | Blob,
      root = ''
    ) {
      if (!ignore(root)) {
        root = root || '';
        if (data instanceof File) {
          formData.append(root, data);
        } else if (Array.isArray(data)) {
          // Handle ManyToMany fields properly - append each array item with the same key
          for (let i = 0; i < data.length; i++) {
            if (data[i] !== null && data[i] !== undefined) {
              formData.append(root, data[i] as string);
            }
          }
        } else if (typeof data === 'object' && data && !Array.isArray(data)) {
          for (const key in data) {
             
            if (data.hasOwnProperty(key)) {
              if (root === '') {
                appendFormData((data as Record<string, unknown>)[key], key);
              } else {
                appendFormData(
                  (data as Record<string, unknown>)[key],
                  root + '.' + key
                );
              }
            }
          }
        } else {
          if (data !== null && typeof data !== 'undefined') {
            formData.append(root, data as string);
          }
        }
      }
    }

    function ignore(root: string) {
      return (
        Array.isArray(ignoreList) &&
        ignoreList.some(function (x) {
          return x === root;
        })
      );
    }

    appendFormData(obj, rootName);

    return formData;
  }
}
