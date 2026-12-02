// @doc docs/product/features/preview-stage-layout.md
import React from 'react';
export default function PreviewHeader({ title }) {
  return <header className="preview-header">
    <h2 title={title} className="preview-title">{title}</h2>
  </header>;
}
