import { WizardTemplate } from "../types";

const soundmap: WizardTemplate = {
  key: "soundmap",
  active: true,
  name: "Sound Map",
  description:
    "Listeners explore a map from anywhere, with photos and text alongside the sound. Participants add recordings pinned to places, building a collective portrait of an area.",
  icon: "Map",
  project: {
    listen_enabled: true,
    geo_listen_enabled: true,
    speak_enabled: true,
    geo_speak_enabled: true,
    max_recording_length_sec: 90,
    recording_radius: 30,
    auto_submit: true,
    ordering: "random",
    repeat_mode: "stop",
    out_of_range_distance: 2000,
    recording_method: "standard",
  },
  // The map *is* the experience: browse a whole region from anywhere, so map
  // listen mode rather than walking, and the sidebar open by default.
  config: {
    listen: {
      availableListenModes: ["map", "walking"],
      geoListenMode: ["map"],
      autoplay: false,
    },
    map: {
      bounds: "auto",
      assetDisplay: "pin",
      rangeCircleOverlayVisible: true,
      showListenerLocationMarker: true,
      assetTypeDisplay: ["audio", "photo", "text"],
    },
    ui: {
      listenSidebar: { active: true, defaultOpen: true },
    },
  },
  audiotrack: {
    min_volume: 0.5,
    max_volume: 1.0,
    min_duration: 10.0,
    max_duration: 60.0,
    min_dead_air: 1.0,
    max_dead_air: 5.0,
  },
  categories: [
    { name: "Kind of Sound", data: "" },
    { name: "Location Type", data: "" },
  ],
  tags: [
    // Kind of Sound tags (categoryIndex 0)
    { value: "Nature", description: "Nature", filter: "", data: "", categoryIndex: 0 },
    { value: "Human", description: "People", filter: "", data: "", categoryIndex: 0 },
    { value: "Mechanical", description: "Machines", filter: "", data: "", categoryIndex: 0 },
    { value: "Music", description: "Music", filter: "", data: "", categoryIndex: 0 },
    { value: "Silence", description: "Quiet", filter: "", data: "", categoryIndex: 0 },
    // Location Type tags (categoryIndex 1)
    { value: "Park", description: "Park", filter: "", data: "", categoryIndex: 1 },
    { value: "Street", description: "Street", filter: "", data: "", categoryIndex: 1 },
    { value: "Indoor", description: "Indoors", filter: "", data: "", categoryIndex: 1 },
    { value: "Waterfront", description: "Waterfront", filter: "", data: "", categoryIndex: 1 },
    { value: "Transit", description: "Transit", filter: "", data: "", categoryIndex: 1 },
  ],
  uiGroups: [
    {
      name: "Kind of Sound",
      header_text: "What type of sound is this?",
      ui_mode: "speak",
      select_type: "single",
      is_active: true,
      categoryIndex: 0,
      tagIndices: [0, 1, 2, 3, 4],
    },
    {
      name: "Location Type",
      header_text: "Where did you record this?",
      ui_mode: "speak",
      select_type: "single",
      is_active: true,
      categoryIndex: 1,
      tagIndices: [5, 6, 7, 8, 9],
    },
    {
      name: "Kind of Sound",
      header_text: "Show me these sounds",
      ui_mode: "listen",
      select_type: "multi",
      is_active: true,
      categoryIndex: 0,
      tagIndices: [0, 1, 2, 3, 4],
    },
    {
      name: "Location Type",
      header_text: "Filter by location type",
      ui_mode: "listen",
      select_type: "multi",
      is_active: true,
      categoryIndex: 1,
      tagIndices: [5, 6, 7, 8, 9],
    },
  ],
  speakers: [],
};

export default soundmap;
