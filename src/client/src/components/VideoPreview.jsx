// @doc docs/product/features/preview-stage-layout.md
import { toMediaUrl } from '../utils/mediaUrl';
import React, { useEffect, useRef, useState } from 'react';
import { Film, Maximize, Pause, Play } from 'lucide-react';
import './VideoPreview.css';
import AudioPlayback from './AudioPlayback';
import { isAudio } from '../../services/chapterAudio';

export default function VideoPreview({
  projectData = {},
  timelineItems = [],
  audioTracks = [],
  projectPath = '',
  mediaRevision = 0,
  activeShot = null,
  playheadTime = 0,
  isPlaying = false,
  onPlayPause,
  onPlaybackEnd,
  onPlayheadChange,
}) {
  const [activeTab, setActiveTab] = useState('preview');
  const videoRefs = useRef([]);
  const [visibleSlot, setVisibleSlot] = useState(0);
  const [videoSlots, setVideoSlots] = useState([
    { itemId: '', url: '', start: 0 },
    { itemId: '', url: '', start: 0 },
  ]);
  const currentItem = activeShot || findItemAtTime(timelineItems, playheadTime);
  const sourceStart = Array.isArray(currentItem?.duration) ? currentItem.duration[0] : 0;
  const localTime = Math.max(0, playheadTime - (currentItem?.timelineStart || 0)) + sourceStart;
  const mediaPath = getMediaPath(currentItem);
  const mediaUrl = toMediaUrl(mediaPath, projectPath, mediaRevision);
  const isVideo = getMediaType(mediaPath) === 'video';
  const totalDuration = getTotalDuration(timelineItems);
  const currentIndex = Math.max(0, timelineItems.findIndex((item) => item.id === currentItem?.id));
  const hiddenSlot = visibleSlot === 0 ? 1 : 0;
  const currentItemId = currentItem?.id || '';

  useEffect(() => {
    if (!currentItemId || !isVideo || !mediaUrl) return;
    const visible = videoSlots[visibleSlot];
    const hidden = videoSlots[hiddenSlot];
    if (visible.itemId === currentItemId && visible.url === mediaUrl) return;
    if (hidden.itemId === currentItemId && hidden.url === mediaUrl) {
      setVisibleSlot(hiddenSlot);
      return;
    }

    setVideoSlots((slots) => {
      const nextSlots = [...slots];
      nextSlots[visibleSlot] = {
        itemId: currentItemId,
        url: mediaUrl,
        start: currentItem?.timelineStart || 0,
      };
      return nextSlots;
    });
  }, [currentItem?.timelineStart, currentItemId, hiddenSlot, isVideo, mediaUrl, videoSlots, visibleSlot]);

  useEffect(() => {
    if (!isVideo) return;
    if (videoSlots[visibleSlot]?.itemId !== currentItemId) return;
    const nextItem = timelineItems[currentIndex + 1];
    const nextPath = getMediaPath(nextItem);
    const nextUrl = toMediaUrl(nextPath, projectPath, mediaRevision);
    if (!nextItem?.id || getMediaType(nextPath) !== 'video' || !nextUrl) return;

    setVideoSlots((slots) => {
      const nextSlots = [...slots];
      const slot = nextSlots[hiddenSlot];
      if (slot.itemId === nextItem.id && slot.url === nextUrl) return slots;
      nextSlots[hiddenSlot] = {
        itemId: nextItem.id,
        url: nextUrl,
        start: nextItem.timelineStart || 0,
      };
      return nextSlots;
    });
  }, [currentIndex, currentItemId, hiddenSlot, isVideo, projectPath, mediaRevision, timelineItems, videoSlots, visibleSlot]);

  useEffect(() => {
    const video = videoRefs.current[visibleSlot];
    if (!video || !isVideo || video.readyState < 1) return;
    video.volume = Math.max(0, Math.min(1, currentItem?.volume ?? 1));
    const targetTime = Math.min(localTime, Number.isFinite(video.duration) ? video.duration : localTime);
    if (Math.abs(video.currentTime - targetTime) > (isPlaying ? 0.2 : 0.01)) {
      video.currentTime = targetTime;
    }
    if (isPlaying && playheadTime < totalDuration && localTime < video.duration) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isPlaying, isVideo, localTime, mediaUrl, visibleSlot, playheadTime, totalDuration, currentItem?.volume]);

  useEffect(() => {
    videoRefs.current.forEach((video, index) => {
      if (!video || index === visibleSlot) return;
      video.pause();
      if (video.readyState >= 1 && video.currentTime !== 0) {
        video.currentTime = 0;
      }
    });
  }, [visibleSlot, videoSlots]);

  // One wall clock drives pictures and every audio layer, including short videos.
  const clockState = useRef({ playheadTime, onPlayheadChange, onPlaybackEnd });
  clockState.current = { playheadTime, onPlayheadChange, onPlaybackEnd };
  useEffect(() => {
    if (!isPlaying) return;
    let last = performance.now();
    let frame;
    const tick = (now) => {
      const state = clockState.current;
      const next = Math.min(totalDuration, state.playheadTime + (now - last) / 1000);
      last = now;
      state.playheadTime = next;
      state.onPlayheadChange?.(next);
      if (next >= totalDuration) state.onPlaybackEnd?.();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, totalDuration]);

  return (
    <div className="video-preview flex flex-col h-full overflow-hidden">
      <AudioPlayback tracks={audioTracks} playheadTime={playheadTime} isPlaying={isPlaying} projectPath={projectPath} mediaRevision={mediaRevision} />
      <main className="preview-body flex-1 min-h-0 flex flex-col">
        <div className="video-preview-stage relative flex-1 min-h-0 overflow-hidden">
          {activeTab === 'preview' ? (
            isAudio(currentItem || {}) ? <div className="absolute inset-0 bg-black" aria-label="音频片段" /> : mediaPath ? (
              isVideo ? (
                <div className="absolute inset-0">
                  {videoSlots.map((slot, index) => (
                    <video
                      key={index}
                      ref={(node) => {
                        videoRefs.current[index] = node;
                      }}
                      src={slot.url}
                      className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-75 ${
                        index === visibleSlot ? 'opacity-100' : 'opacity-0'
                      }`}
                      muted={false}
                      playsInline
                      preload="auto"
                      onLoadedMetadata={(event) => {
                        if (index !== visibleSlot) return;
                        const video = event.currentTarget;
                        video.currentTime = Math.min(localTime, Number.isFinite(video.duration) ? video.duration : localTime);
                        if (isPlaying && playheadTime < totalDuration) video.play().catch(() => {});
                      }}
                    />
                  ))}
                </div>
              ) : (
                <img key={mediaUrl} src={mediaUrl} className="absolute inset-0 w-full h-full object-contain" alt="项目预览" />
              )
            ) : (
              <EmptyPreview />
            )
          ) : (
            <ShotAttributes item={currentItem} />
          )}
        </div>

        <footer className="video-preview-controls px-2">
          <div className="video-preview-clock flex items-center gap-1.5 text-[13px] font-mono tabular-nums">
            <span className="text-[#5EEAD4]">{formatClock(playheadTime)}</span>
            <span className="text-gray-600">/</span>
            <span className="text-gray-500">{formatClock(totalDuration)}</span>
          </div>

          <div className="video-preview-playback">
            <button aria-label={isPlaying ? '暂停' : '播放'} className="text-white hover:scale-110 transition-transform p-2" onClick={onPlayPause}>
              {isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
            </button>
          </div>

          <div className="video-preview-actions">
            <div className="video-preview-tabs flex p-1 rounded-lg">
              <button
                onClick={() => setActiveTab('preview')}
                className={`px-4 py-1 text-[12px] rounded-md transition-all ${activeTab === 'preview' ? 'text-[#5EEAD4]' : 'text-gray-400 hover:text-white'}`}
              >
                预览
              </button>
              <button
                onClick={() => setActiveTab('attributes')}
                className={`px-4 py-1 text-[12px] rounded-md transition-all ${activeTab === 'attributes' ? 'text-[#5EEAD4]' : 'text-gray-400 hover:text-white'}`}
              >
                属性
              </button>
            </div>
            <button aria-label="全屏预览" className="text-gray-400 hover:text-white transition-colors p-1">
              <Maximize size={18} />
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}

function EmptyPreview() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-gray-500">
      <Film size={44} strokeWidth={1.4} />
      <div className="text-sm text-gray-400">暂无预览素材</div>
      <div className="max-w-sm text-center text-xs leading-6 text-gray-600">
        生成或导入镜头图片/视频后，这里会读取项目 JSON 中的素材路径进行预览。
      </div>
    </div>
  );
}

function ShotAttributes({ item }) {
  if (!item) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-[#111111] text-xs text-gray-500">
        选择一个镜头后查看属性。
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col gap-4 overflow-y-auto bg-[#111111] p-6 custom-scrollbar">
      <h3 className="text-sm font-semibold text-white/90">镜头属性</h3>
      <AttributeBlock
        title="描述"
        items={[
          ['镜头描述', item.description],
          ['image_prompt', item.image_prompt || item.shot_prompt?.image_prompt],
          ['video_prompt', item.video_prompt || item.shot_prompt?.video_prompt],
        ]}
      />
      <AttributeBlock
        title="镜头语言"
        items={[
          ['景别', item.shot_size],
          ['机位', item.camera_angle],
          ['运动', formatValue(item.camera_motion)],
          ['主体动作', item.subject_action],
          ['场景动作', item.scene_action],
          ['情绪', item.mood],
          ['连续性', formatValue(item.continuity_notes)],
        ]}
      />
      <AttributeBlock
        title="生成状态"
        items={[
          ['首帧', item.first_frame_exists ? '已生成' : '未生成'],
          ['视频', item.media_exists ? '已生成' : '未生成'],
          ['时长', `${item.timelineDuration || item.duration || 0}s`],
          ['画幅', item.ratio || '跟随项目'],
          ['分辨率', item.resolution],
        ]}
      />
    </div>
  );
}

function AttributeBlock({ title, items }) {
  return (
    <section>
      <h4 className="mb-2 text-[11px] font-medium text-white/70">{title}</h4>
      <div className="space-y-2">
        {items.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[76px_minmax(0,1fr)] gap-3 rounded-lg border border-white/5 bg-[#1A1C22] px-3 py-2 text-[12px] leading-5">
            <div className="text-gray-500">{label}</div>
            <div className="min-w-0 whitespace-pre-wrap break-words text-gray-300">
              {hasValue(value) ? value : <span className="text-gray-600">未填写</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function getMediaPath(item) {
  return item?.file_path || item?.filePath || item?.video_path || item?.first_frame || item?.firstFrame || '';
}

function findItemAtTime(items, time) {
  return items.find((item) => time >= (item.timelineStart || 0) && time < (item.timelineEnd || 0))
    || items[items.length - 1]
    || null;
}

function getTotalDuration(items) {
  return items.reduce((total, item) => Math.max(total, item.timelineEnd || 0), 0);
}


function getMediaType(filePath) {
  const cleanPath = String(filePath || '').split(/[?#]/)[0].toLowerCase();
  if (['.mp4', '.mov', '.webm', '.m4v'].some((ext) => cleanPath.endsWith(ext))) return 'video';
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].some((ext) => cleanPath.endsWith(ext))) return 'image';
  return 'asset';
}

function formatClock(value) {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  const minutes = Math.floor(safe / 60).toString().padStart(2, '0');
  const seconds = Math.floor(safe % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function hasValue(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'number') return true;
  return typeof value === 'string' && value.trim().length > 0;
}

function formatValue(value) {
  if (Array.isArray(value)) return value.filter(Boolean).join('；');
  if (typeof value === 'number') return `${value}s`;
  if (typeof value === 'string') return value.trim();
  return '';
}
