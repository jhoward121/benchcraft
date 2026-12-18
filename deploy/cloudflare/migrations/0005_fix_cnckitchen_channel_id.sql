-- Fix CNC Kitchen's exact YouTube Channel ID so Spotlight and live detection hydrate cleanly
UPDATE spotlight_channels
SET channel_id = 'UCiczXOhGpvoQGhOL16EZiTg',
    channel_url = 'https://www.youtube.com/channel/UCiczXOhGpvoQGhOL16EZiTg',
    uploads_playlist_id = 'UUiczXOhGpvoQGhOL16EZiTg'
WHERE channel_id = 'UCiczXkzohfZtmEO6PYzohKQ';

UPDATE settings
SET value = '2000-01-01T00:00:00.000Z'
WHERE key = 'spotlight_last_synced_at';
