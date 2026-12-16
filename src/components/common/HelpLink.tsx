// ---------------------------------------------------------------------------
// A small "?" that opens a help page in a new tab (utilities/help.ts). Used
// beside card headings that carry an idea worth reading about.
// ---------------------------------------------------------------------------
import HelpOutline from "@mui/icons-material/HelpOutline";
import { IconButton, Tooltip } from "@mui/material";
import { HelpPage, helpUrl } from "../../utilities/help";

const HelpLink = ({
  page,
  label = "Learn more",
  color = "action",
}: {
  page: HelpPage;
  /** Tooltip and accessible name. */
  label?: string;
  color?: "action" | "inherit";
}) => (
  <Tooltip title={label}>
    <IconButton
      size="small"
      href={helpUrl(page)}
      target="_blank"
      rel="noopener"
      aria-label={label}
      sx={{ color: color === "inherit" ? "inherit" : "text.secondary" }}
    >
      <HelpOutline fontSize="small" />
    </IconButton>
  </Tooltip>
);

export default HelpLink;
