// @doc docs/product/features/native-project-window.md
import { createContext, useContext, useEffect } from 'react';

export const ProjectWindowTitleContext = createContext(null);

export function useProjectWindowTitle(title) {
  const setTitle = useContext(ProjectWindowTitleContext);
  useEffect(() => {
    setTitle?.(title);
    return () => setTitle?.('');
  }, [title, setTitle]);
}
