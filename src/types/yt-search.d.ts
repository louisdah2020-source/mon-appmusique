declare module 'yt-search' {
  export interface YtSearchVideoResult {
    videoId: string;
    title: string;
    timestamp: string;
    seconds: number;
    views: number;
    author: {
      name: string;
    };
  }

  export interface YtSearchResult {
    videos: YtSearchVideoResult[];
  }

  function ytSearch(query: string): Promise<YtSearchResult>;
  function ytSearch(options: {videoId: string}): Promise<YtSearchVideoResult>;
  export default ytSearch;
}
