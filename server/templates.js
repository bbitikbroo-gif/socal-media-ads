// 15 original video templates. Text defaults are structural prompts, never factual claims about a product.
// beat: [title, weight, {scene fields}, en line, bn line, en second line, bn second line]
const b = (title, w, look, en, bn, en2 = '', bn2 = '') => ({ title, w, look, en, bn, en2, bn2 });
const T = (id, name, description, o) => ({ id, name, description, aspect: '16:9', duration: 15, color: '#0b1233', accent: '#38bdf8', category: 'general', ...o });

export const TEMPLATES = [
  T('cinematic', 'Cinematic Brand Intro', 'Letterboxed titles with light sweep', { color: '#05060d', accent: '#f5c26b', beats: [
    b('Cold open', 1, { style: 'title', fx: 'rays', motion: 'zoom-in' }, 'Introducing', 'পরিচিত হোন'),
    b('Brand reveal', 1.5, { style: 'title', fx: 'bokeh', motion: 'zoom-in' }, '{name}', '{name}', 'A new chapter', 'নতুন অধ্যায়'),
    b('Sign-off', 1, { style: 'title', fx: 'particles', motion: 'zoom-out' }, '{name}', '{name}', 'Discover more', 'আরও জানুন')] }),
  T('logo3d', '3D Logo Animation', 'Rotating extruded emblem (3D-style, drawn locally)', { duration: 6, color: '#070a1f', accent: '#67e8f9', logo: true, beats: [
    b('3D logo', 1, { style: 'logo3d', fx: 'grid', transition: 'cut', motion: 'none' }, '{name}', '{name}')] }),
  T('product', 'Product Showcase', 'Floating image card with feature captions', { color: '#141019', accent: '#fb923c', beats: [
    b('Product', 1.2, { style: 'showcase', fx: 'gradient', motion: 'zoom-in' }, '{name}', '{name}', 'Meet the product', 'পণ্যটি দেখুন'),
    b('Feature', 1, { style: 'showcase', fx: 'bokeh', motion: 'pan' }, 'A closer look', 'কাছ থেকে দেখুন', 'Add your key feature', 'মূল বৈশিষ্ট্য লিখুন'),
    b('Call to action', 1, { style: 'showcase', fx: 'gradient', motion: 'zoom-out' }, 'Learn more', 'আরও জানুন', '{name}', '{name}')] }),
  T('corporate', 'Corporate Presentation', 'Clean slides with accent rule', { color: '#0a1a2f', accent: '#60a5fa', beats: [
    b('Title slide', 1, { style: 'slide', fx: 'gradient' }, '{name}', '{name}', 'Company overview', 'প্রতিষ্ঠান পরিচিতি'),
    b('What we do', 1.2, { style: 'slide', fx: 'grid', transition: 'slide' }, 'What we do', 'আমরা যা করি', 'Add your services', 'আপনার সেবা লিখুন'),
    b('How we work', 1.2, { style: 'slide', fx: 'gradient', transition: 'slide' }, 'How we work', 'আমাদের কাজের ধারা', 'Plan · Build · Support', 'পরিকল্পনা · নির্মাণ · সহায়তা'),
    b('Contact', 1, { style: 'slide', fx: 'particles' }, 'Let us talk', 'যোগাযোগ করুন', 'Add your contact details', 'যোগাযোগের তথ্য লিখুন')] }),
  T('reels', 'Social Media Reels', 'Fast vertical cuts with pop typography', { aspect: '9:16', color: '#1b0c33', accent: '#f472b6', beats: [
    b('Hook', 1, { style: 'caption', fx: 'bokeh', anim: 'pop', transition: 'zoom' }, '{name}', '{name}'),
    b('Point', 1, { style: 'caption', fx: 'waves', anim: 'rise', transition: 'slide' }, 'Here is the idea', 'ভাবনাটা হলো'),
    b('Follow up', 1, { style: 'caption', fx: 'particles', anim: 'pop', transition: 'zoom' }, 'Save this for later', 'পরে দেখার জন্য রাখুন')] }),
  T('shorts', 'YouTube Shorts', 'Vertical hook, points and outro', { aspect: '9:16', duration: 20, color: '#1a0508', accent: '#f87171', beats: [
    b('Hook', 0.8, { style: 'caption', fx: 'rays', anim: 'pop', transition: 'cut' }, '{name}', '{name}'),
    b('Point 1', 1, { style: 'lower-third', fx: 'grid', transition: 'slide' }, 'Point one', 'প্রথম বিষয়', 'Add detail', 'বিস্তারিত লিখুন'),
    b('Point 2', 1, { style: 'lower-third', fx: 'waves', transition: 'slide' }, 'Point two', 'দ্বিতীয় বিষয়', 'Add detail', 'বিস্তারিত লিখুন'),
    b('Outro', 0.8, { style: 'caption', fx: 'bokeh', anim: 'pop' }, 'Thanks for watching', 'দেখার জন্য ধন্যবাদ')] }),
  T('tech', 'Technology Launch', 'Perspective grid and typewriter reveal', { color: '#030b17', accent: '#22d3ee', beats: [
    b('Signal', 1, { style: 'caption', fx: 'grid', anim: 'type' }, 'Something new is coming', 'নতুন কিছু আসছে'),
    b('Reveal', 1.4, { style: 'title', fx: 'rays', transition: 'zoom' }, '{name}', '{name}', 'Technology launch', 'প্রযুক্তি উদ্বোধন'),
    b('Details', 1, { style: 'slide', fx: 'particles' }, 'Launch details', 'উদ্বোধনের তথ্য', 'Add date and link', 'তারিখ ও লিংক লিখুন')] }),
  T('sports', 'Sports Information', 'Scoreboard-style bars for match information (no betting)', { color: '#04170d', accent: '#4ade80', beats: [
    b('Match', 1.2, { style: 'lower-third', fx: 'rays' }, '{name}', '{name}', 'Match information', 'খেলার তথ্য'),
    b('Schedule', 1, { style: 'lower-third', fx: 'grid', transition: 'slide' }, 'Date and venue', 'তারিখ ও ভেন্যু', 'To be confirmed', 'পরে জানানো হবে'),
    b('Follow', 1, { style: 'lower-third', fx: 'waves', transition: 'slide' }, 'Stay informed', 'খবর রাখুন', 'Check official sources', 'অফিসিয়াল সূত্র দেখুন')] }),
  T('motion', 'Motion Graphics', 'Abstract shapes and kinetic words', { color: '#10082a', accent: '#a78bfa', beats: [
    b('Shapes', 1, { style: 'caption', fx: 'orbits', anim: 'pop' }, '{name}', '{name}'),
    b('Flow', 1, { style: 'caption', fx: 'waves', anim: 'type', transition: 'slide' }, 'Ideas in motion', 'গতিময় ভাবনা'),
    b('Finish', 1, { style: 'title', fx: 'bokeh', transition: 'zoom' }, '{name}', '{name}')] }),
  T('news', 'News Presentation', 'Headline bar layout; add your own source', { color: '#14070a', accent: '#ef4444', beats: [
    b('Headline', 1.2, { style: 'lower-third', fx: 'grid' }, '{name}', '{name}', 'Headline', 'শিরোনাম'),
    b('Story', 1.3, { style: 'lower-third', fx: 'gradient', transition: 'slide' }, 'What happened', 'যা ঘটেছে', 'Add verified details', 'যাচাইকৃত তথ্য লিখুন'),
    b('Source', 0.8, { style: 'lower-third', fx: 'gradient' }, 'Source', 'তথ্যসূত্র', 'Add your source', 'সূত্র লিখুন')] }),
  T('music', 'Music Visualizer', 'Bars driven by your uploaded audio', { color: '#090520', accent: '#e879f9', duration: 30, beats: [
    b('Visualizer', 1, { style: 'visualizer', fx: 'particles', motion: 'none', transition: 'cut' }, '{name}', '{name}')] }),
  T('education', 'Educational Video', 'Lesson title, numbered points and recap', { duration: 30, color: '#08202a', accent: '#2dd4bf', beats: [
    b('Lesson', 1, { style: 'title', fx: 'gradient' }, '{name}', '{name}', 'A short lesson', 'একটি ছোট পাঠ'),
    b('Idea 1', 1.2, { style: 'slide', fx: 'grid', transition: 'slide', anim: 'type' }, '1. The idea', '১. মূল ধারণা', 'Add an explanation', 'ব্যাখ্যা লিখুন'),
    b('Idea 2', 1.2, { style: 'slide', fx: 'grid', transition: 'slide', anim: 'type' }, '2. An example', '২. একটি উদাহরণ', 'Add an example', 'উদাহরণ লিখুন'),
    b('Recap', 1, { style: 'slide', fx: 'particles' }, 'Recap', 'সারসংক্ষেপ', 'Add the takeaway', 'মূল শিক্ষা লিখুন')] }),
  T('event', 'Event Announcement', 'Framed invitation with date and place', { color: '#1c1205', accent: '#fbbf24', beats: [
    b('Invite', 1, { style: 'event', fx: 'bokeh' }, 'You are invited', 'আপনি আমন্ত্রিত'),
    b('Event', 1.4, { style: 'event', fx: 'particles', transition: 'zoom' }, '{name}', '{name}', 'Date · Time · Venue', 'তারিখ · সময় · স্থান'),
    b('RSVP', 1, { style: 'event', fx: 'rays' }, 'Save the date', 'তারিখটি মনে রাখুন', 'Add RSVP details', 'নিবন্ধনের তথ্য লিখুন')] }),
  T('app', 'App Promotion', 'Phone frame showing your screenshots', { aspect: '9:16', color: '#061428', accent: '#38bdf8', beats: [
    b('App', 1, { style: 'device', fx: 'gradient' }, '{name}', '{name}', 'Meet the app', 'অ্যাপটি দেখুন'),
    b('Screen', 1.2, { style: 'device', fx: 'waves', transition: 'slide' }, 'What it does', 'যা যা করে', 'Add a feature', 'একটি ফিচার লিখুন'),
    b('Get it', 1, { style: 'device', fx: 'bokeh' }, 'Try {name}', '{name} ব্যবহার করে দেখুন', 'Add where to get it', 'কোথায় পাবেন লিখুন')] }),
  T('gaming', 'Responsible Gaming Awareness', 'Harm-awareness message. Regulated: needs human approval to export', { duration: 20, color: '#0a1620', accent: '#5eead4', category: 'responsible_gaming', beats: [
    b('Awareness', 1, { style: 'title', fx: 'gradient' }, 'Gambling can be addictive', 'জুয়া আসক্তি তৈরি করতে পারে'),
    b('Limits', 1, { style: 'slide', fx: 'waves' }, 'It is not a way to make money', 'এটি আয়ের উপায় নয়', 'Losses can harm you and your family', 'ক্ষতি আপনার ও পরিবারের উপর পড়ে'),
    b('Help', 1, { style: 'slide', fx: 'particles' }, 'Struggling? Seek help', 'সমস্যা হলে সাহায্য নিন', 'Talk to someone you trust or a health professional', 'বিশ্বস্ত কেউ বা স্বাস্থ্যকর্মীর সাথে কথা বলুন'),
    b('Age', 0.8, { style: 'title', fx: 'gradient' }, '18+ only. Play responsibly or not at all.', '১৮+ · দায়িত্বশীল থাকুন, অথবা খেলবেন না')] }),
];

export const template = (id) => TEMPLATES.find((t) => t.id === id);
// Plain-language triggers (English and Bangla). Order matters: more specific first.
export const KEYWORDS = [
  ['gaming', /responsible[ -]gam(ing|bling)( awareness)?|gambling[ -](harm )?awareness|দায়িত্বশীল গেমিং|জুয়া সচেতনতা/i],
  ['logo3d', /\b3[- ]?d logo\b|\blogo 3[- ]?d\b|থ্রিডি লোগো|৩ডি লোগো|3ডি লোগো/i],
  ['cinematic', /\bcinematic\b|\bbrand intro(duction)?\b|সিনেমাটিক|ব্র্যান্ড (ইন্ট্রো|পরিচিতি)/i],
  ['product', /\bproduct( showcase)?\b|প্রোডাক্ট|পণ্য(ের)?/i],
  ['corporate', /\bcorporate\b|\bpresentation\b|কর্পোরেট|প্রেজেন্টেশন/i],
  ['shorts', /\b(youtube )?shorts\b|শর্টস/i],
  ['reels', /\breels?\b|\bsocial media\b|রিলস?|সোশ্যাল মিডিয়া/i],
  ['tech', /\btech(nology)? launch\b|\blaunch\b|প্রযুক্তি উদ্বোধন|লঞ্চ/i],
  ['sports', /\bsports?\b|\bmatch info\w*\b|স্পোর্টস|খেলার( খবর| তথ্য)?/i],
  ['motion', /\bmotion graphics?\b|মোশন গ্রাফিক্স?/i],
  ['news', /\bnews\b|নিউজ|সংবাদ|খবরের?/i],
  ['music', /\bmusic( visuali[sz]er)?\b|\bvisuali[sz]er\b|মিউজিক|গানের|ভিজ্যুয়ালাইজার/i],
  ['education', /\beducation(al)?\b|\bexplainer\b|\blesson\b|শিক্ষামূলক|শিক্ষা/i],
  ['event', /\bevent\b|\bannouncement\b|\binvitation\b|ইভেন্ট|অনুষ্ঠান(ের)?|ঘোষণা/i],
  ['app', /\bapp( promo(tion)?)?\b|অ্যাপ(ের)?( প্রমোশন)?(?![\u0980-\u09FF])/i],
];
