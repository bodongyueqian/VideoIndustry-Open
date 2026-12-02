import React, { useEffect, useMemo, useState } from 'react';
import ProjectWelcome from '../components/ProjectWelcome';
import ScriptPanel from '../components/ScriptPanel';
import VideoPreview from '../components/VideoPreview';
import Timeline from '../components/Timeline';
import { chapterAudio } from '../../services/chapterAudio';
import VideoExport from '../components/VideoExport';
import AssetMediaPreview, { MediaPlaybackBoundary } from '../components/AssetMediaPreview';
import { getAssetKey, resolveSelectedAsset } from '../utils/assetPreview';
import { useProjectWindowTitle } from '../components/ProjectWindowTitle';
import { createProjectRefresh } from '../utils/projectRefresh';

export default function CompactProjectEditor() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('章节');
  const [selectedAssetKey, setSelectedAssetKey] = useState('');
  const [activeChapterId, setActiveChapterId] = useState('');
  const [projectData, setProjectData] = useState(null);
  const [projectPath, setProjectPath] = useState('');
  const [shotConstraints, setShotConstraints] = useState(null);
  const [activeShotId, setActiveShotId] = useState('');
  const [playheadTime, setPlayheadTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaRevision, setMediaRevision] = useState(0);
  const [refreshError, setRefreshError] = useState('');
  const chapterList = useMemo(() => {
    const indexed = projectData?.story?.chapters || [];
    const loaded = projectData?.chapters || [];
    const all = [...indexed, ...loaded.filter((chapter) => !indexed.some((item) =>
      (item.chapter_id || item.id) === (chapter.chapter_id || chapter.id)))];
    return all.map((chapter, index) => {
    const chapterId = chapter?.chapter_id || chapter?.id;
    const loadedChapter = (projectData?.chapters || []).find((item) =>
      item?.chapter_id === chapterId || item?.id === chapterId
    );
    const mergedChapter = {
      ...chapter,
      ...loadedChapter,
      chapter_id: chapterId || loadedChapter?.chapter_id || loadedChapter?.id,
    };
    const title = mergedChapter?.title || `章节${index + 1}`;
    const scripts = [];
    const timeline = Array.isArray(mergedChapter?.timeline) ? mergedChapter.timeline : [];

    if (timeline.length > 0) {
      timeline.forEach((item, timelineIndex) => {
        if ((item?.type || 'shot') !== 'shot') return;
        scripts.push({
          id: item?.id || `shot_${String(timelineIndex + 1).padStart(3, '0')}`,
          title: item?.title || item?.name || `镜头 ${String(timelineIndex + 1).padStart(2, '0')}`,
          content: item?.description || item?.title || item?.prompt_path || `镜头 ${timelineIndex + 1}`,
          promptPath: item?.prompt_path || item?.promptPath || '',
          filePath: item?.file_path || item?.filePath || '',
          firstFrame: item?.first_frame || item?.firstFrame || item?.thumbnail || '',
          shotSize: item?.shot_size || item?.shotSize || '',
          cameraMotion: item?.camera_motion || item?.cameraMotion || '',
          mood: item?.mood || '',
          duration: item?.duration,
          kind: 'shot',
        });
      });
    }

    return { ...mergedChapter, title, scripts };
    });
  }, [projectData]);

  const projectTitle = projectData?.settings?.project_name || projectData?.story?.title || '未命名项目';
  useProjectWindowTitle(projectData ? projectTitle : '');
  const assets = projectData?.assets || [];
  const selectedAsset = resolveSelectedAsset(assets, selectedAssetKey);
  const selectedAssetDetails = (shotConstraints?.constraints || []).find((item) =>
    (selectedAsset?.chapterId && item.chapterId === selectedAsset.chapterId && item.id === selectedAsset.id)
    || (selectedAsset?.prompt_path && item.prompt_path === selectedAsset.prompt_path));
  useEffect(() => {
    setSelectedAssetKey(getAssetKey(selectedAsset));
  }, [selectedAsset]);
  const handleTabChange = (tab) => {
    setIsPlaying(false);
    setActiveTab(tab);
  };
  const handleSelectChapter = (id) => {
    setActiveChapterId(id);
    setActiveShotId('');
    setPlayheadTime(0);
    setIsPlaying(false);
  };
  useEffect(() => {
    if (!chapterList.some((chapter) => (chapter.chapter_id || chapter.id) === activeChapterId)) {
      handleSelectChapter(chapterList[0]?.chapter_id || chapterList[0]?.id || '');
    }
  }, [chapterList, activeChapterId]);

  const timelineItems = useMemo(() => chapterList.filter((chapter) => (chapter.chapter_id || chapter.id) === activeChapterId).flatMap((chapter) => {
    const timeline = Array.isArray(chapter?.timeline) ? chapter.timeline : [];
    return timeline.map((item, index) => ({
      ...item,
      id: item.id || `shot_${String(index + 1).padStart(3, '0')}`,
      chapterId: chapter.chapter_id || chapter.id,
      timelineIndex: index,
      title: item.title || item.name || item.description || `镜头 ${String(index + 1).padStart(2, '0')}`,
    }));
  }), [chapterList, activeChapterId]);

  const timelineItemsWithShotData = useMemo(() => timelineItems.map((item) => {
    const constraint = (shotConstraints?.constraints || []).find((candidate) => (
      (candidate.chapterId === item.chapterId && candidate.id && item.id && candidate.id === item.id)
      || (candidate.chapterId === item.chapterId && candidate.index === item.timelineIndex)
      || (candidate.prompt_path && (candidate.prompt_path === item.prompt_path || candidate.prompt_path === item.promptPath))
    ));
    return constraint ? { ...item, shotJson: constraint } : item;
  }), [shotConstraints, timelineItems]);

  const timedTimelineItems = useMemo(() => {
    let cursor = 0;
    return timelineItemsWithShotData.map((item) => {
      const duration = getDuration(item) || 5;
      const next = {
        ...item,
        timelineStart: cursor,
        timelineEnd: cursor + duration,
        timelineDuration: duration,
      };
      cursor += duration;
      return next;
    });
  }, [timelineItemsWithShotData]);

  const audioTracks = useMemo(() => chapterAudio(chapterList.find((chapter) => (chapter.chapter_id || chapter.id) === activeChapterId) || {}, getTotalDuration(timedTimelineItems)), [chapterList, activeChapterId, timedTimelineItems]);

  const activeShot = useMemo(() => timedTimelineItems.find((item) => item.id === activeShotId)
    || findItemAtTime(timedTimelineItems, playheadTime)
    || timedTimelineItems.find((item) => (item.type || 'shot') === 'shot')
    || timedTimelineItems[0]
    || null, [activeShotId, playheadTime, timedTimelineItems]);

  useEffect(() => {
    if (!timedTimelineItems.length) {
      setActiveShotId('');
      return;
    }
    if (!activeShotId || !timedTimelineItems.some((item) => item.id === activeShotId)) {
      setActiveShotId(timedTimelineItems[0].id || '');
    }
  }, [activeShotId, playheadTime, timedTimelineItems]);

  const handleSeek = (time) => {
    if (activeTab === '资产') handleTabChange('章节');
    const nextTime = Math.max(0, Math.min(time, getTotalDuration(timedTimelineItems)));
    setPlayheadTime(nextTime);
    const item = findItemAtTime(timedTimelineItems, nextTime);
    if (item?.id) setActiveShotId(item.id);
  };

  const handleSelectShot = (shotId) => {
    handleTabChange('章节');
    setActiveShotId(shotId);
    const item = timedTimelineItems.find((candidate) => candidate.id === shotId);
    if (item) {
      setPlayheadTime(item.timelineStart || 0);
    }
  };

  const handlePlayPause = () => {
    if (!isPlaying && playheadTime >= getTotalDuration(timedTimelineItems)) {
      handleSeek(0);
    }
    setIsPlaying((value) => !value);
  };

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.loadProjectData) { setLoading(false); return undefined; }
    let disposed = false;
    let currentPath = '';
    let revision = 0;
    const refresh = createProjectRefresh({
      load: async () => {
        const [project, constraints] = await Promise.all([
          api.loadProjectData(), api.getShotConstraints?.(),
        ]);
        return { project, constraints };
      },
      apply: ({ project, constraints }) => {
        setProjectData(project.data || {});
        if (constraints?.success) setShotConstraints(constraints.data || null);
        setMediaRevision(revision);
        setRefreshError('');
        setLoading(false);
      },
      onError: () => { setLoading(false); setRefreshError('项目文件暂时无法读取，已保留上次内容。修正文件后会自动刷新。'); },
    });
    const unsubscribe = api.onProjectChanged?.((event) => {
      if (disposed || (currentPath && event.projectPath !== currentPath)) return;
      revision = event.revision;
      if (currentPath) refresh.request();
    });
    const initialize = async () => {
      const requested = new URLSearchParams(window.location.search).get('projectPath');
      if (requested && api.openProject) {
        const result = await api.openProject(requested);
        if (disposed) return;
        if (!result?.success) throw new Error(result?.error || '项目加载失败');
      }
      const current = await api.getCurrentProject?.();
      if (disposed) return;
      if (!current?.success || !current.data) { setLoading(false); return; }
      currentPath = current.data;
      setProjectPath(currentPath);
      refresh.request();
    };
    initialize().catch(() => {
      if (!disposed) { setLoading(false); setRefreshError('项目加载失败，请重新打开项目。'); }
    });
    return () => {
      disposed = true;
      unsubscribe?.();
      refresh.dispose();
    };
  }, []);

  if (!projectData) return (
    <ProjectWelcome loading={loading} error={refreshError} onOpen={() => window.electronAPI?.openProjectDialog()} />
  );

  return (
    <div className="h-screen w-full bg-[var(--app-bg)] flex flex-col overflow-hidden text-[#374151] antialiased">
      {refreshError && <div role="status" className="bg-amber-950 px-4 py-2 text-xs text-amber-200">{refreshError}</div>}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <ScriptPanel
          activeTab={activeTab}
          onTabChange={handleTabChange}
          activeChapterId={activeChapterId}
          onSelectChapter={handleSelectChapter}
          chapters={chapterList}
          assets={assets}
          selectedAsset={selectedAsset}
          onSelectAsset={(asset) => { setIsPlaying(false); setSelectedAssetKey(getAssetKey(asset)); }}
          settings={projectData?.settings || {}}
          shotConstraints={shotConstraints}
          projectPath={projectPath}
          mediaRevision={mediaRevision}
          activeShotId={activeShotId}
          onSelectShot={handleSelectShot}
        />

        <div className="project-preview relative flex-1 flex flex-col gap-3 min-w-0">
          <VideoExport chapterId={activeChapterId} chapterTitle={chapterList.find((chapter) => (chapter.chapter_id || chapter.id) === activeChapterId)?.title} disabled={!projectData} />
          {activeTab === '资产' ? <AssetMediaPreview projectTitle={projectTitle} asset={selectedAsset} details={selectedAssetDetails} projectPath={projectPath} mediaRevision={mediaRevision} /> : <MediaPlaybackBoundary key={`${activeChapterId}:${mediaRevision}`}>
          <VideoPreview
            key={activeChapterId}
            projectData={projectData || {}}
            audioTracks={audioTracks}
            timelineItems={timedTimelineItems}
            projectPath={projectPath}
            mediaRevision={mediaRevision}
            activeShot={activeShot}
            playheadTime={playheadTime}
            isPlaying={isPlaying}
            onPlayPause={handlePlayPause}
            onPlaybackEnd={() => setIsPlaying(false)}
            onPlayheadChange={handleSeek}
          />
          </MediaPlaybackBoundary>}
        </div>


      </main>

      <Timeline
        key={activeChapterId}
        chapterId={activeChapterId}
        audioTracks={audioTracks}
        onAudioEdit={() => setIsPlaying(false)}
        onSaveAudio={async (request) => {
          const result = await window.electronAPI.mutateAudio(activeChapterId, request);
          if (result.success) { const loaded = await window.electronAPI.loadProjectData(); if (loaded.success) setProjectData(loaded.data); }
          return result;
        }}
        chapterTitle={chapterList.find((chapter) => (chapter.chapter_id || chapter.id) === activeChapterId)?.title}
        timelineItems={timedTimelineItems}
        projectPath={projectPath}
        mediaRevision={mediaRevision}
        activeShotId={activeShotId}
        playheadTime={playheadTime}
        onSelectShot={handleSelectShot}
        onSeek={handleSeek}
      />

    </div>
  );
}


function getDuration(item) {
  if (typeof item.duration === 'number') return item.duration;
  if (Array.isArray(item.duration) && item.duration.length === 2) return Math.max(0, item.duration[1] - item.duration[0]);
  return 0;
}

function getTotalDuration(items) {
  return items.reduce((total, item) => Math.max(total, item.timelineEnd || 0), 0);
}

function findItemAtTime(items, time) {
  return items.find((item) => time >= (item.timelineStart || 0) && time < (item.timelineEnd || 0))
    || items[items.length - 1]
    || null;
}
