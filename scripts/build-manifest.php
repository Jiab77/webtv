#!/usr/bin/env php
<?php
/**
 * Regenerate data/manifest.json from iptv-org docs/en/playlists.md.
 *
 * Usage:
 *   php scripts/build-manifest.php
 *
 * The source is a single constant below. It is fetched with cURL
 * (User-Agent, timeout, fail on HTTP error). No argument, no local copy.
 *
 * Only the three axes requested by the project are kept: category, language,
 * broadcast area (countries + regions). Everything else is ignored.
 */

declare(strict_types=1);

const BASE = 'https://iptv-org.github.io/iptv';
const SOURCE_URL = 'https://raw.githubusercontent.com/iptv-org/iptv/master/docs/en/playlists.md';

const CATEGORY_ROW = '~<tr><td>([^<]+)</td><td align="right">(\d+)</td><td nowrap><code>'
    . 'https://iptv-org\.github\.io/iptv/categories/([a-z0-9-]+)\.m3u</code></td></tr>~';

const LANGUAGE_ROW = '~<tr><td>([^<]+)</td><td align="right">(\d+)</td>'
    . '<td nowrap><code>'
    . 'https://iptv-org\.github\.io/iptv/languages/([a-z0-9-]+)\.m3u</code></td></tr>~';

const AREA_LINE = '~^- (.*?)\s<code>https://iptv-org\.github\.io/iptv/(countries|regions)/'
    . '([a-z0-9-]+)\.m3u</code>~m';

const CATEGORY_EMOJIS = [
    'Animation' => '🎬', 'Auto' => '🚗', 'Business' => '💼', 'Classic' => '📻',
    'Comedy' => '😂', 'Cooking' => '🍳', 'Culture' => '🎭', 'Documentary' => '🎥',
    'Education' => '🎓', 'Entertainment' => '✨', 'Family' => '👨‍👩‍👧', 'General' => '📺',
    'Interactive' => '🎮', 'Kids' => '🧸', 'Legislative' => '🏛️', 'Lifestyle' => '🌿',
    'Movies' => '🎞️', 'Music' => '🎵', 'News' => '📰', 'Outdoor' => '🏕️', 'Public' => '🏤',
    'Relax' => '☯️', 'Religious' => '🕊️', 'Science' => '🔬', 'Series' => '📽️',
    'Shop' => '🛍️', 'Sports' => '🏆', 'Travel' => '✈️', 'Weather' => '🌦️',
    'Woman' => '♀️', 'XXX' => '🔞', 'Undefined' => '❓',
];

// Flags indexed by iptv-org language code (ISO 639-3). The first 12 are the
// ones from the validated visual skeleton and must not change.
const LANGUAGE_FLAGS = [
    'eng' => '🇬🇧', 'spa' => '🇪🇸', 'rus' => '🇷🇺', 'fra' => '🇫🇷',
    'por' => '🇵🇹', 'ara' => '🇸🇦', 'ita' => '🇮🇹', 'hin' => '🇮🇳',
    'deu' => '🇩🇪', 'ron' => '🇷🇴', 'zho' => '🇨🇳', 'fas' => '🇮🇷',
    'tur' => '🇹🇷', 'nld' => '🇳🇱', 'ind' => '🇮🇩', 'hun' => '🇭🇺',
    'pol' => '🇵🇱', 'ukr' => '🇺🇦', 'dan' => '🇩🇰', 'vie' => '🇻🇳',
    'tam' => '🇮🇳', 'swe' => '🇸🇪', 'bul' => '🇧🇬', 'ces' => '🇨🇿',
    'ben' => '🇧🇩', 'ell' => '🇬🇷', 'urd' => '🇵🇰', 'mal' => '🇮🇳',
    'kor' => '🇰🇷', 'nor' => '🇳🇴', 'pan' => '🇮🇳', 'tha' => '🇹🇭',
    'slk' => '🇸🇰', 'tel' => '🇮🇳', 'heb' => '🇮🇱', 'cat' => '🇪🇸',
    'kaz' => '🇰🇿', 'sqi' => '🇦🇱', 'mon' => '🇲🇳', 'srp' => '🇷🇸',
    'kur' => '🇮🇶', 'hrv' => '🇭🇷', 'kan' => '🇮🇳', 'mkd' => '🇲🇰',
    'khm' => '🇰🇭', 'swa' => '🇰🇪', 'guj' => '🇮🇳', 'pus' => '🇦🇫',
    'jpn' => '🇯🇵', 'mar' => '🇮🇳', 'undefined' => '🏳️', 'pap' => '🇨🇼',
    'mya' => '🇲🇲', 'fin' => '🇫🇮', 'asm' => '🇮🇳', 'nep' => '🇳🇵',
    'bel' => '🇧🇾', 'lit' => '🇱🇹', 'slv' => '🇸🇮', 'tgk' => '🇹🇯',
    'kat' => '🇬🇪', 'hat' => '🇭🇹', 'sin' => '🇱🇰', 'bho' => '🇮🇳',
    'bos' => '🇧🇦', 'prd' => '🇦🇫', 'lug' => '🇺🇬', 'lav' => '🇱🇻',
    'ori' => '🇮🇳', 'kir' => '🇰🇬', 'som' => '🇸🇴', 'aze' => '🇦🇿',
    'glg' => '🇪🇸', 'tgl' => '🇵🇭', 'yue' => '🇭🇰', 'hye' => '🇦🇲',
    'eus' => '🇪🇸', 'div' => '🇲🇻', 'est' => '🇪🇪', 'msa' => '🇲🇾',
    'tuk' => '🇹🇲', 'ltz' => '🇱🇺', 'mai' => '🇮🇳', 'mlt' => '🇲🇹',
    'und' => '🏳️', 'uzb' => '🇺🇿', 'amh' => '🇪🇹', 'kin' => '🇷🇼',
    'jav' => '🇮🇩', 'cmn' => '🇨🇳', 'cnr' => '🇲🇪', 'afr' => '🇿🇦',
    'hau' => '🇳🇬', 'gle' => '🇮🇪', 'lao' => '🇱🇦', 'lin' => '🇨🇩',
    'wol' => '🇸🇳', 'zza' => '🇹🇷', 'isl' => '🇮🇸', 'rom' => '🇷🇴',
    'sun' => '🇮🇩', 'kik' => '🇰🇪', 'mak' => '🇮🇩', 'mri' => '🇳🇿',
    'run' => '🇧🇮', 'yor' => '🇳🇬', 'ceb' => '🇵🇭', 'cgg' => '🇺🇬',
    'fil' => '🇵🇭', 'gla' => '🇬🇧', 'hmn' => '🇨🇳', 'icr' => '🇬🇧',
    'kok' => '🇮🇳', 'lat' => '🇻🇦', 'mos' => '🇧🇫', 'ory' => '🇮🇳',
    'arb' => '🇸🇦', 'tmh' => '🇲🇱', 'ttj' => '🇺🇬', 'uig' => '🇨🇳',
    'dje' => '🇳🇪', 'abk' => '🇬🇪', 'ach' => '🇺🇬', 'adh' => '🇺🇬',
    'afg' => '🇦🇫', 'aho' => '🇮🇳', 'asp' => '🇩🇿', 'alz' => '🇺🇬',
    'aii' => '🇮🇶', 'ayb' => '🇧🇯', 'aym' => '🇧🇴', 'bam' => '🇲🇱',
    'bak' => '🇷🇺', 'bib' => '🇧🇫', 'box' => '🇧🇫', 'tzm' => '🇲🇦',
    'ckb' => '🇮🇶', 'nya' => '🇲🇼', 'hne' => '🇮🇳', 'luo' => '🇰🇪',
    'dyu' => '🇨🇮', 'arz' => '🇪🇬', 'ewe' => '🇬🇭', 'far' => '🇸🇧',
    'fon' => '🇧🇯', 'ful' => '🇬🇳', 'gom' => '🇮🇳', 'gux' => '🇧🇫',
    'gcf' => '🇬🇵', 'grn' => '🇵🇾', 'hmo' => '🇵🇬', 'czh' => '🇨🇳',
    'iku' => '🇨🇦', 'its' => '🇳🇬', 'kbp' => '🇹🇬', 'kab' => '🇩🇿',
    'pam' => '🇵🇭', 'kmz' => '🇮🇷', 'mkw' => '🇨🇩', 'bbo' => '🇧🇫',
    'kon' => '🇨🇩', 'koo' => '🇨🇩', 'kdi' => '🇺🇬', 'lah' => '🇵🇰',
    'laj' => '🇺🇬', 'lob' => '🇧🇫', 'lua' => '🇨🇩', 'lus' => '🇮🇳',
    'lee' => '🇧🇫', 'mnk' => '🇬🇲', 'rkm' => '🇧🇫', 'stj' => '🇨🇲',
    'sym' => '🇨🇲', 'nan' => '🇨🇳', 'xms' => '🇲🇦', 'dgi' => '🇬🇭',
    'nyn' => '🇺🇬', 'nyo' => '🇺🇬', 'gug' => '🇵🇾', 'fuc' => '🇸🇳',
    'que' => '🇵🇪', 'acf' => '🇱🇨', 'smo' => '🇼🇸', 'sat' => '🇮🇳',
    'ser' => '🇺🇸', 'scn' => '🇮🇹', 'snd' => '🇵🇰', 'sfs' => '🇿🇦',
    'nbl' => '🇿🇦', 'sbd' => '🇨🇲', 'ssw' => '🇸🇿', 'shy' => '🇩🇿',
    'shi' => '🇲🇦', 'taq' => '🇲🇱', 'rif' => '🇲🇦', 'tat' => '🇷🇺',
    'bod' => '🇨🇳', 'tig' => '🇪🇷', 'tir' => '🇪🇷', 'tpi' => '🇵🇬',
    'tso' => '🇲🇿', 'ven' => '🇿🇦', 'svc' => '🇻🇨', 'cym' => '🇬🇧',
    'fry' => '🇳🇱', 'xho' => '🇿🇦', 'sah' => '🇷🇺', 'yua' => '🇲🇽',
    'zul' => '🇿🇦',
];

function languageFlag(string $code): string
{
    return LANGUAGE_FLAGS[$code] ?? '';
}

function clean(string $label): string
{
    return trim(html_entity_decode($label, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}

function flag(string $label): string
{
    return preg_match('/^([\x{1F1E6}-\x{1F1FF}]{2})\s/u', $label, $match) ? $match[1] : '';
}

function categoryEmoji(string $name): string
{
    return CATEGORY_EMOJIS[$name] ?? '▫️';
}

/** Fetch the source over HTTPS. Exits on transport or HTTP error. */
function fetchSource(string $url): string
{
    $handle = curl_init($url);
    if ($handle === false) {
        fwrite(STDERR, "Cannot initialize cURL" . PHP_EOL);
        exit(1);
    }
    curl_setopt_array($handle, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => 'webtv-manifest-builder/1.0 (+https://github.com/Jiab77/webtv)',
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_FAILONERROR => true,
    ]);
    $body = curl_exec($handle);
    if ($body === false) {
        fwrite(STDERR, "Fetch failed: " . curl_error($handle) . PHP_EOL);
        exit(1);
    }
    return $body;
}

/** @return array<string, mixed> */
function build(string $markdown): array
{
    preg_match_all(CATEGORY_ROW, $markdown, $categoryMatches, PREG_SET_ORDER);
    $categories = [];
    foreach ($categoryMatches as $match) {
        if ((int) $match[2] <= 0) {
            continue;
        }
        $name = clean($match[1]);
        $categories[] = [
            'name' => $name,
            'count' => (int) $match[2],
            'url' => BASE . '/categories/' . $match[3] . '.m3u',
            'emoji' => categoryEmoji($name),
        ];
    }

    preg_match_all(LANGUAGE_ROW, $markdown, $languageMatches, PREG_SET_ORDER);
    $languages = [];
    foreach ($languageMatches as $match) {
        $languages[] = [
            'name' => clean($match[1]),
            'count' => (int) $match[2],
            'url' => BASE . '/languages/' . $match[3] . '.m3u',
            'emoji' => languageFlag($match[3]),
        ];
    }
    usort($languages, static fn(array $a, array $b): int => $b['count'] <=> $a['count']);

    preg_match_all(AREA_LINE, $markdown, $areaMatches, PREG_SET_ORDER);
    $countries = [];
    $regions = [];
    foreach ($areaMatches as $match) {
        $label = clean($match[1]);
        $item = [
            'name' => $label,
            'flag' => flag($label),
            'url' => BASE . '/' . $match[2] . '/' . $match[3] . '.m3u',
        ];
        if ($match[2] === 'countries') {
            $countries[] = $item;
        } else {
            $regions[] = $item;
        }
    }

    return [
        'source' => SOURCE_URL,
        'axes' => [
            'category' => ['title' => 'Categories', 'items' => $categories],
            'language' => ['title' => 'Languages', 'items' => $languages],
            'area' => [
                'title' => 'Areas',
                'groups' => [
                    'countries' => ['title' => 'Countries', 'items' => $countries],
                    'regions' => ['title' => 'Regions', 'items' => $regions],
                ],
            ],
        ],
    ];
}

$markdown = fetchSource(SOURCE_URL);
$data = build($markdown);

$required = [
    'categories' => $data['axes']['category']['items'],
    'languages' => $data['axes']['language']['items'],
    'countries' => $data['axes']['area']['groups']['countries']['items'],
    'regions' => $data['axes']['area']['groups']['regions']['items'],
];
foreach ($required as $label => $items) {
    if ($items === []) {
        fwrite(STDERR, "Unexpected source content: no {$label} found" . PHP_EOL);
        exit(1);
    }
}

$output = dirname(__DIR__) . '/data/manifest.json';
$json = json_encode(
    $data,
    JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
);

$directory = dirname($output);
if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
    fwrite(STDERR, "Cannot create directory: {$directory}" . PHP_EOL);
    exit(1);
}
if (file_put_contents($output, $json . PHP_EOL) === false) {
    fwrite(STDERR, "Cannot write output: {$output}" . PHP_EOL);
    exit(1);
}

$axes = $data['axes'];
printf(
    "Wrote %s: %d categories, %d languages, %d countries, %d regions" . PHP_EOL,
    $output,
    count($axes['category']['items']),
    count($axes['language']['items']),
    count($axes['area']['groups']['countries']['items']),
    count($axes['area']['groups']['regions']['items'])
);
