const { db } = require('./server/db.ts');

const isFrontpage = true;
const topicSlug = 'all';
const type = 'all';
const search = '';
const limit = 60;

const where = [];
const params = [];

if (topicSlug && topicSlug !== 'all') {
  where.push('t.slug = ?');
  params.push(topicSlug);
}

if (isFrontpage) {
  where.push("NOT (c.content_type = 'youtube' AND (EXISTS (SELECT 1 FROM spotlight_videos sv WHERE ('yt-' || sv.video_id) = c.external_id) OR LOWER(c.author) IN (SELECT LOWER(name) FROM spotlight_channels)))");
  where.push("LOWER(c.publisher) NOT IN ('pei private equity', 'mealeys', 'los alamos reporter', 'south oc beaches', 'patch', 'car and driver', 'capeandislands.org')");
}

if (type === 'editorial') {
  where.push("(c.external_id LIKE 'editorial-%' OR c.publisher = 'BenchCraft Editorial')");
} else if (type === 'current_news') {
  where.push("(c.content_type = 'news' OR (c.content_type = 'magazine' AND c.external_id NOT LIKE 'editorial-%' AND c.publisher != 'BenchCraft Editorial'))");
} else if (type && type !== 'all') {
  where.push('c.content_type = ?');
  params.push(type);
} else if (isFrontpage && !search) {
  where.push("(c.content_type IN ('youtube', 'news') OR (c.content_type = 'magazine' AND c.external_id NOT LIKE 'editorial-%' AND c.publisher != 'BenchCraft Editorial'))");
}

if (search) {
  where.push('(c.title LIKE ? OR c.summary LIKE ? OR c.keywords_json LIKE ? OR c.author LIKE ?)');
  const like = '%' + search + '%';
  params.push(like, like, like, like);
}

const sql = `
  SELECT c.id, c.content_type, c.title, c.published_at, c.publisher, c.author, t.name AS topic_name, t.slug AS topic_slug, t.accent_color AS topic_accent
  FROM content_items c
  JOIN topics t ON t.id = c.topic_id
  ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
  ORDER BY ${isFrontpage ? 'c.published_at DESC, c.id DESC' : "CASE WHEN c.external_id LIKE 'seed-%' THEN 1 ELSE 0 END, CASE WHEN c.thumbnail_url IS NOT NULL THEN 0 ELSE 1 END, c.published_at DESC, c.id DESC"}
  LIMIT ?
`;
params.push(limit);

console.log('SQL:', sql);
console.log('Params:', params);

const rows = db.prepare(sql).all(...params);
console.log('Rows found:', rows.length);
rows.forEach((row, i) => {
  console.log(i+1 + '. [' + row.content_type + '] ' + row.title.substring(0,60) + ' - ' + row.publisher + ' - ' + row.published_at + ' - topic: ' + row.topic_name);
});