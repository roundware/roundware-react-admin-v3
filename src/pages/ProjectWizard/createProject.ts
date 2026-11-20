// ---------------------------------------------------------------------------
// Project Setup Wizard — Sequential API call orchestrator
// ---------------------------------------------------------------------------
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import { CreationStep, TempId, WizardState } from "./types";
import { getTemplate } from "./templates";
import { groupName, stepApplies } from "./wizardSteps";
import { embedOptionsFor } from "../Publish/RecorderOptions";

type ProgressCallback = (steps: CreationStep[]) => void;

interface IdMap {
  [tempId: string]: number;
}

function post(url: string, body: Record<string, unknown>) {
  return apiFetcher(url, {
    method: "POST",
    body: JSON.stringify(body),
    headers: new Headers({ "Content-Type": "application/json" }),
  });
}

/**
 * Execute all API calls to create the project and its associated resources.
 * Calls `onProgress` after each step so the UI can update.
 * Returns the newly created project's ID on success.
 */
export async function executeCreation(
  state: WizardState,
  onProgress: ProgressCallback
): Promise<number> {
  // What hidden steps leave out (wizardSteps.ts). Playback is made either
  // way, from its defaults, so turning Listen on later just works.
  const makeSpeakers = stepApplies("speakers", state) && !state.skipSpeakers && state.speakers.length > 0;
  const makeEmbed = stepApplies("embed", state) && state.embed.include;
  // Menus for what people do here: a Listen-only project gets no Speak
  // questions, a Speak-only one no Listen filters.
  const uiGroups = state.uiGroups.filter((g) =>
    g.ui_mode === "listen" ? state.project.listen_enabled : state.project.speak_enabled
  );

  const steps: CreationStep[] = [
    { label: "Creating project...", status: "pending" },
    { label: "Setting up playback...", status: "pending" },
    { label: "Creating tag categories...", status: "pending" },
    { label: "Creating tags...", status: "pending" },
    { label: "Creating UI groups...", status: "pending" },
    { label: "Creating UI items...", status: "pending" },
  ];

  if (makeSpeakers) {
    steps.push({ label: "Creating speakers...", status: "pending" });
  }

  const update = (index: number, patch: Partial<CreationStep>) => {
    steps[index] = { ...steps[index], ...patch };
    onProgress([...steps]);
  };

  const audioFailures: string[] = [];
  const catIdMap: IdMap = {};
  const tagIdMap: IdMap = {};
  const groupIdMap: IdMap = {};

  let stepIdx = 0;

  // 1. Create project
  update(stepIdx, { status: "in_progress" });
  let projectId: number;
  try {
    const projectBody: Record<string, unknown> = {
      name: state.project.name,
      description: state.project.description,
      latitude: state.project.latitude,
      longitude: state.project.longitude,
      language_ids: state.project.language_ids,
      max_recording_length_sec: state.project.max_recording_length_sec,
      auto_submit: state.project.auto_submit,
      listen_enabled: state.project.listen_enabled,
      // A location setting under a mode that's off is off.
      geo_listen_enabled: state.project.listen_enabled && state.project.geo_listen_enabled,
      speak_enabled: state.project.speak_enabled,
      geo_speak_enabled: state.project.speak_enabled && state.project.geo_speak_enabled,
      allow_speak_tags: state.project.allow_speak_tags,
      allow_photos: state.project.allow_photos,
      allow_text: state.project.allow_text,
      recording_radius: state.project.recording_radius,
      out_of_range_distance: state.project.out_of_range_distance,
      repeat_mode: state.project.repeat_mode,
      ordering: state.project.ordering,
      recording_method: state.project.recording_method,
      sharing_url: state.project.sharing_url,
      legal_agreement: state.project.legal_agreement,
    };
    if (state.project.localizations) {
      projectBody.localizations = state.project.localizations;
    }
    if (makeEmbed) {
      projectBody.embed_allowed_sites = state.embed.sites;
      projectBody.embed_options = state.embed.options ?? embedOptionsFor(state.project);
    }
    // Seed ui_config_json from the chosen template. Read from the template
    // rather than wizard state because the wizard has no config step — the
    // document is applied once at creation and edited afterwards in the
    // project's Advanced configuration panel.
    const template = state.templateKey ? getTemplate(state.templateKey) : undefined;
    if (template && Object.keys(template.config).length > 0) {
      projectBody.ui_config_json = template.config;
    }
    const { json } = await post("/projects/", projectBody);
    projectId = json.id;
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 2. Create audiotrack
  stepIdx++;
  update(stepIdx, { status: "in_progress" });
  try {
    await post("/audiotracks/", {
      project_id: projectId,
      ...state.audiotrack,
    });
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 3. Create tag categories (reuse existing ones by name)
  stepIdx++;
  update(stepIdx, { status: "in_progress" });
  try {
    // Fetch existing tag categories for this tenant
    const { json: existingCats } = await apiFetcher("/tagcategories/");
    const existingByName: Record<string, number> = {};
    const catList = Array.isArray(existingCats)
      ? existingCats
      : existingCats?.results ?? existingCats?.data ?? [];
    for (const ec of catList) {
      if (ec.name && ec.id) {
        existingByName[ec.name.toLowerCase()] = ec.id;
      }
    }

    for (const cat of state.categories) {
      const existingId = existingByName[cat.name.toLowerCase()];
      if (existingId) {
        // Reuse existing category
        catIdMap[cat.tempId] = existingId;
      } else {
        // Create new category
        const { json } = await post("/tagcategories/", {
          name: cat.name,
          data: cat.data,
        });
        catIdMap[cat.tempId] = json.id;
        // Track newly created so subsequent categories with same name reuse it
        existingByName[cat.name.toLowerCase()] = json.id;
      }
    }
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 4. Create tags
  stepIdx++;
  update(stepIdx, { status: "in_progress" });
  try {
    for (const tag of state.tags) {
      const { json } = await post("/tags/", {
        project_id: projectId,
        value: tag.value,
        description: tag.description,
        tag_category_id: catIdMap[tag.categoryTempId],
        filter: tag.filter,
        data: tag.data,
      });
      tagIdMap[tag.tempId] = json.id;
    }
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 5. Create UI groups
  stepIdx++;
  update(stepIdx, { status: "in_progress" });
  try {
    for (let i = 0; i < uiGroups.length; i++) {
      const group = uiGroups[i];
      const { json } = await post("/uigroups/", {
        project_id: projectId,
        name: groupName(state, group),
        tag_category_id: catIdMap[group.categoryTempId],
        ui_mode: group.ui_mode,
        select_type: group.select_type,
        is_active: group.is_active,
        header_text: group.header_text,
        sort_index: i,
      });
      groupIdMap[group.tempId] = json.id;
    }
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 6. Create UI items (linking tags to groups)
  stepIdx++;
  update(stepIdx, { status: "in_progress" });
  try {
    for (const group of uiGroups) {
      const realGroupId = groupIdMap[group.tempId];
      for (let i = 0; i < group.tagTempIds.length; i++) {
        const tagTempId: TempId = group.tagTempIds[i];
        const realTagId = tagIdMap[tagTempId];
        if (realTagId !== undefined) {
          await post("/uiitems/", {
            ui_group_id: realGroupId,
            tag_id: realTagId,
            sort_index: i,
            is_active: true,
            is_default: false,
          });
        }
      }
    }
    update(stepIdx, { status: "completed" });
  } catch (e) {
    update(stepIdx, { status: "error", error: String(e) });
    throw e;
  }

  // 7. Create speakers (if not skipped)
  if (makeSpeakers) {
    stepIdx++;
    update(stepIdx, { status: "in_progress" });
    try {
      for (const spk of state.speakers) {
        const { json: createdSpeaker } = await post("/speakers/", {
          project_id: projectId,
          code: spk.code,
          is_active: spk.is_active,
          is_global: !!spk.is_global,
          attenuation_distance: spk.attenuation_distance,
          min_volume: spk.min_volume,
          max_volume: spk.max_volume,
          fill_color: spk.fill_color,
          border_color: spk.border_color,
          // Required unless it plays everywhere — the web app throws on a
          // shapeless local speaker. The server derives boundary and
          // attenuation_border from this.
          shape: spk.shape,
        });

        // Audio is a second request: the upload endpoint is keyed on the
        // speaker's id, which only exists now. A failure here is reported but
        // does not abort creation — the project and speaker are already valid,
        // and the audio can be added later from the Speakers page.
        if (spk.audioFile && createdSpeaker?.id) {
          const formData = new FormData();
          formData.append("file", spk.audioFile);
          formData.append("set_as", "uri");
          try {
            await apiFetcher(`/speakers/${createdSpeaker.id}/upload-audio/`, {
              method: "POST",
              body: formData,
            });
          } catch (e) {
            console.error(`Audio upload failed for speaker "${spk.code}"`, e);
            audioFailures.push(spk.code || "(unnamed)");
          }
        }
      }
      // The project and speakers are valid either way, so a failed audio upload
      // is reported rather than thrown — but it is reported, not swallowed.
      update(stepIdx, {
        status: "completed",
        error: audioFailures.length
          ? `Audio upload failed for: ${audioFailures.join(", ")}. ` +
            `Add it from the Speakers page.`
          : undefined,
      });
    } catch (e) {
      update(stepIdx, { status: "error", error: String(e) });
      throw e;
    }
  }

  return projectId;
}
