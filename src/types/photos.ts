export type PhotoProviderId =
  | 'unsplash'
  | 'pexels'
  | 'wikivoyage'
  | 'wikipedia'
  | 'wikimedia';

export interface DestinationPhoto {
  id: string;
  title: string;
  caption: string;
  imageUrl: string;
  thumbUrl: string;
  width?: number;
  height?: number;
  provider: PhotoProviderId;
  attribution: string;
  authorName?: string;
  sourceUrl: string;
  license?: string;
  matchedPlace: string;
}

export interface DestinationPhotoCollection {
  query: string;
  matchedPlaceTitle: string;
  summary?: string;
  photos: DestinationPhoto[];
  providersUsed: PhotoProviderId[];
  cached: boolean;
}
