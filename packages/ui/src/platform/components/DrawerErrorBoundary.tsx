"use client";

import React from "react";
import { PanelErrorBoundary } from "./PanelErrorBoundary";

export interface DrawerErrorBoundaryProps {
  readonly title?: string;
  readonly onClose?: () => void;
  readonly children: React.ReactNode;
}

export class DrawerErrorBoundary extends React.Component<DrawerErrorBoundaryProps> {
  override render(): React.JSX.Element {
    return (
      <PanelErrorBoundary
        variant="drawer"
        title={this.props.title}
        onClose={this.props.onClose}
      >
        {this.props.children}
      </PanelErrorBoundary>
    );
  }
}
