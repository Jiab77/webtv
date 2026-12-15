#!/usr/bin/env php
<?php
/**
 * Regenerate data/manifest.json from iptv-org PLAYLISTS.md.
 *
 * Usage:
 *   php scripts/build-manifest.php <path/to/PLAYLISTS.md> [output.json]
 *
 * Only the three axes requested by the project are kept: category, language,
 * broadcast area (countries + regions). Everything else is ignored.
 */

declare(strict_types=1);

const BASE = 'https://iptv-org.github.io/iptv';

const CATEGORY_ROW = '~<tr><td>([^<]+)</td><td align="right">(\d+)</td><td nowrap><code>'
    . 'https://iptv-org\.github\.io/iptv/categories/([a-z0-9-]+)\.m3u</code></td></tr>~';

const LANGUAGE_ROW = '~<tr><td align="left">([^<]+)</td><td align="right">(\d+)</td>'
    . '<td align="left" nowrap><code>'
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
        'source' => 'https://github.com/iptv-org/iptv/blob/master/PLAYLISTS.md',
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

if ($argc < 2 || $argc > 3) {
    fwrite(STDERR, file_get_contents(__FILE__) . PHP_EOL);
    exit(2);
}

$source = $argv[1];
if (!is_file($source) || !is_readable($source)) {
    fwrite(STDERR, "Cannot read source: {$source}" . PHP_EOL);
    exit(1);
}

$output = $argv[2] ?? 'data/manifest.json';
$data = build((string) file_get_contents($source));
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
