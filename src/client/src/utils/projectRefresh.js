// @arch docs/src/client/架构设计.md
// @test handlers/projectRefresh.test.js
// A refresh publishes a complete snapshot; incomplete JSON never replaces the UI.
export function createProjectRefresh({ load, apply, onError, retryDelays = [150, 350, 700, 1400] }) {
  let generation = 0;
  let disposed = false;
  let timer;
  const attempt = async (token, count) => {
    try {
      const snapshot = await load();
      if (disposed || token !== generation) return;
      if (!snapshot.project?.success || snapshot.constraints?.success === false
        || hasReadError(snapshot.project.data)) {
        throw new Error(snapshot.project?.error || snapshot.constraints?.error || 'Incomplete project JSON');
      }
      apply(snapshot);
    } catch (error) {
      if (disposed || token !== generation) return;
      if (count < retryDelays.length) {
        timer = setTimeout(() => attempt(token, count + 1), retryDelays[count]);
      } else {
        onError?.(error);
      }
    }
  };
  return {
    request() {
      if (disposed) return;
      clearTimeout(timer);
      void attempt(++generation, 0);
    },
    dispose() {
      disposed = true;
      generation += 1;
      clearTimeout(timer);
    },
  };
}

function hasReadError(value) {
  if (!value || typeof value !== 'object') return false;
  return Boolean(value.__read_error) || Object.values(value).some(hasReadError);
}
