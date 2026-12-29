<script lang="ts" module>
  // 24×24 stroke icons.
  const PATHS: Record<string, string> = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    library: 'M4 4h4v16H4zM10 4h4v16h-4zM16.5 4.6l3.9-1 3.6 15.5-3.9 1z',
    plus: 'M12 5v14M5 12h14',
    board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
    move: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
    // Writing on a PDF's pages.
    pen: 'M3 21l1.5-5.5L16 4a2.1 2.1 0 0 1 3 3L7.5 18.5zM14 6l3 3',
    marker: 'M9 15l-3 3v3h6l1-2M9 15l7.5-11.5a1.5 1.5 0 0 1 2.1-.4l1.8 1.2a1.5 1.5 0 0 1 .4 2.1L13 19zM15 21h6',
    eraser: 'M7 21h13M5.5 16.5l9-10a2 2 0 0 1 2.9 0l2.6 2.6a2 2 0 0 1 0 2.9L12 21H8l-2.5-2.5a1.4 1.4 0 0 1 0-2zM10 12l5 5',
    undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    minus: 'M5 12h14',
    settings:
      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
    back: 'M15 18l-6-6 6-6',
    chevron: 'M6 9l6 6 6-6',
    close: 'M18 6 6 18M6 6l12 12',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    sync: 'M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5',
    cloudOff: 'M2 2l20 20M17.5 17.5H7a5 5 0 0 1-1.3-9.8M10 5.3A6 6 0 0 1 18 10h.5a4 4 0 0 1 3 6.6',
    check: 'M20 6 9 17l-5-5',
    alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
    filter: 'M22 3H2l8 9.5V19l4 2v-8.5z',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
    image: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M16 9h.01',
    book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
    up: 'M18 15l-6-6-6 6',
    barcode: 'M3 5v14M7 5v14M11 5v14M14 5v14M18 5v14M21 5v14M3 5h3M18 5h3M3 19h3M18 19h3',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
    grip: 'M9 5.5h.01M15 5.5h.01M9 12h.01M15 12h.01M9 18.5h.01M15 18.5h.01',
    chart: 'M3 21h18M6 17v-6M11 17V7M16 17v-9M20 17v-4',
    play: 'M7 4.5v15l12.5-7.5z',
    music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    speaker: 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9 2h6',
    flame: 'M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 1-3 0-5-2-7-1 4-4 7-4 12 0 5 3 8 7 8z',
    quote: 'M3 21c3 0 7-1 7-8V5H3v7h4M14 21c3 0 7-1 7-8V5h-7v7h4',
    words: 'M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 0 2 2h13M9 8h6M9 12h4',
    calendar: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14H3zM3 10h18M8 2v4M16 2v4',
    bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
    repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    bag: 'M6 7h12l1 14H5zM9 7V5a3 3 0 0 1 6 0v2',
    gift: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
    pin: 'M8 3h8M10 3v6l-3.5 4.5h11L14 9V3M12 13.5V21',
    sliders: 'M20 6h-6M10 6H4M14 4v4M20 12h-8M8 12H4M8 10v4M20 18h-4M12 18H4M16 16v4',
    shelf: 'M5 4v14M9 6v12M13 4v14M17.5 5.5l2.5 12.5M3 20h18',
    place: 'M12 21.5s7-6.1 7-11.5a7 7 0 1 0-14 0c0 5.4 7 11.5 7 11.5zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    timeline: 'M6 3v18M4 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M11 7h9M11 12h6M11 17h9',
  };

  // The Arcadia looks' own line icons, where they have one (rects and circles drawn as paths).
  const TASKHUB: Record<string, string> = {
    plus: 'M12 5v14M5 12h14',
    calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4',
    check: 'm5 12 5 5 9-11',
    close: 'M6 6l12 12M18 6 6 18',
    copy: 'M9 9h11v11H9zM5 15V4h11',
    quote: 'M4 4v16M9 7h11M9 12h11M9 17h7',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2',
    chevron: 'm6 9 6 6 6-6',
    repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
    sync: 'M20 11a8 8 0 0 0-14.9-3M4 13a8 8 0 0 0 14.9 3M4 4v4h4M20 20v-4h-4',
    image: 'M3 4h18v16H3zm0 12 5-5 4 4 3-3 6 6M17.6 9a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0z',
    edit: 'M4 20h4L19 9l-4-4L4 16z',
    alert: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  };
</script>

<script lang="ts">
  import { skin } from '../lib/skin.svelte';

  // `filled`: solid rather than outlined (e.g. a pin that is on).
  let { name, size = 20, label, filled = false }: { name: string; size?: number; label?: string; filled?: boolean } = $props();
  const arcadia = $derived(skin.current !== 'classic');
  const d = $derived((arcadia && TASKHUB[name]) || PATHS[name]);
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={filled ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width={arcadia ? (size <= 12 ? 2.2 : 1.7) : 1.9}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden={label ? undefined : 'true'}
  role={label ? 'img' : undefined}
  aria-label={label}
>
  <path {d} stroke-width={name === 'grip' ? 3 : undefined} />
</svg>
