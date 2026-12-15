import React from "react";
import {
  LegalDocumentSurface,
  type LegalDocumentSurfaceProps,
  type LegalSection,
} from "./LegalDocumentSurface";
import {
  ResponsiblePlayControls,
  type ResponsiblePlayControlsProps,
} from "./ResponsiblePlayControls";

export { ResponsiblePlayControls, type LegalSection, type ResponsiblePlayControlsProps };

export type JuegoResponsableLegalSurfaceProps = Omit<
  LegalDocumentSurfaceProps,
  "slug" | "actionPanel"
> & {
  controlsProps?: ResponsiblePlayControlsProps;
};

export function JuegoResponsableLegalSurface({
  controlsProps,
  ...props
}: JuegoResponsableLegalSurfaceProps): React.JSX.Element {
  return (
    <LegalDocumentSurface
      {...props}
      slug="juego-responsable"
      actionPanel={<ResponsiblePlayControls {...controlsProps} />}
    />
  );
}
