import React, {useEffect, useState} from 'react';
import {Disc3} from 'lucide-react';
import type {OfflineTrack} from '../types/music';

interface TrackArtworkProps {
  track: Pick<OfflineTrack, 'title' | 'coverBlob' | 'coverUrlFallback'>;
  className?: string;
}

export const TrackArtwork: React.FC<TrackArtworkProps> = ({track, className = 'w-12 h-12'}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    if (!track.coverBlob) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(track.coverBlob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [track.coverBlob]);

  const src = blobUrl || track.coverUrlFallback;

  if (!src || imgFailed) {
    return (
      <div
        className={`${className} rounded-xl bg-[#EFE8FA] dark:bg-[#211B33] border border-[#E3DAF4] dark:border-white/10 flex items-center justify-center shrink-0 text-[#6D38C5] dark:text-[#C4B5FD]`}
        aria-hidden="true"
      >
        <Disc3 className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`Pochette de ${track.title}`}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${className} rounded-xl object-cover bg-[#EFE8FA] dark:bg-[#211B33] border border-[#E3DAF4] dark:border-white/10 shrink-0`}
    />
  );
};
