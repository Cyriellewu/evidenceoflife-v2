/**
 * Roll a district, borough or ward up to the city it belongs to, so a travel
 * stamp is one per city: 海淀区 / "Haidian District" → 北京 / Beijing, Brooklyn
 * → New York. Owner (2026-12-20): "Haidian got its own stamp? Just make one for
 * Beijing."
 *
 * Client-side and data-free on purpose (works in the public demo). Only places
 * whose district names are well known are listed; a district name that also
 * exists elsewhere (朝阳区 is in Beijing and Changchun; there is a Manhattan in
 * Kansas) is only rolled up when the point, if known, is near that city and the
 * saved country, if any, matches.
 */

/**
 * A saved city row whose name is a placeholder: "Unknown" / "未知" is what a
 * reverse geocode that failed when the place was saved leaves behind. Neither
 * the Map city list nor the stamp album ever shows one as a city.
 */
export const isPlaceholderCityName = (name?: string | null): boolean => !name || /^(unknown|未知)$/i.test(name.trim());

export interface CityRollupTarget {
  zh: string;
  en: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  lat: number;
  lng: number;
  /** A point within this distance of the centre counts as this city. */
  km: number;
}

interface RollupEntry extends CityRollupTarget {
  /** Chinese district stems (no 区/县 suffix). */
  zhStems?: string[];
  /** Lowercased English stems (no " District" suffix). Pinyin for Chinese districts. */
  enStems?: string[];
  /** Exact names (lowercased) that are this city itself or a part of it. */
  aliases?: string[];
}

const ENTRIES: RollupEntry[] = [
  {
    zh: '北京', en: 'Beijing', country: 'CN', lat: 39.9042, lng: 116.4074, km: 120,
    zhStems: ['东城', '西城', '朝阳', '丰台', '石景山', '海淀', '门头沟', '房山', '通州', '顺义', '昌平', '大兴', '怀柔', '平谷', '密云', '延庆'],
    enStems: ['dongcheng', 'xicheng', 'chaoyang', 'fengtai', 'shijingshan', 'haidian', 'mentougou', 'fangshan', 'tongzhou', 'shunyi', 'changping', 'daxing', 'huairou', 'pinggu', 'miyun', 'yanqing'],
    aliases: ['北京', '北京市', 'beijing', 'beijing shi', 'peking'],
  },
  {
    zh: '上海', en: 'Shanghai', country: 'CN', lat: 31.2304, lng: 121.4737, km: 100,
    zhStems: ['黄浦', '徐汇', '长宁', '静安', '普陀', '虹口', '杨浦', '闵行', '宝山', '嘉定', '浦东新', '浦东', '金山', '松江', '青浦', '奉贤', '崇明'],
    enStems: ['huangpu', 'xuhui', 'changning', "jing'an", 'jingan', 'putuo', 'hongkou', 'yangpu', 'minhang', 'baoshan', 'jiading', 'pudong new', 'pudong', 'jinshan', 'songjiang', 'qingpu', 'fengxian', 'chongming'],
    aliases: ['上海', '上海市', 'shanghai', 'shanghai shi'],
  },
  {
    zh: '天津', en: 'Tianjin', country: 'CN', lat: 39.3434, lng: 117.3616, km: 110,
    zhStems: ['和平', '河东', '河西', '南开', '河北', '红桥', '东丽', '西青', '津南', '北辰', '武清', '宝坻', '滨海新', '宁河', '静海', '蓟州'],
    enStems: ['heping', 'hedong', 'hexi', 'nankai', 'hebei', 'hongqiao', 'dongli', 'xiqing', 'jinnan', 'beichen', 'wuqing', 'baodi', 'binhai new', 'binhai', 'ninghe', 'jinghai', 'jizhou'],
    aliases: ['天津', '天津市', 'tianjin', 'tianjin shi'],
  },
  {
    zh: '重庆', en: 'Chongqing', country: 'CN', lat: 29.563, lng: 106.5516, km: 250,
    zhStems: ['万州', '涪陵', '渝中', '大渡口', '江北', '沙坪坝', '九龙坡', '南岸', '北碚', '綦江', '大足', '渝北', '巴南', '黔江', '长寿', '江津', '合川', '永川', '南川', '璧山', '铜梁', '潼南', '荣昌', '开州', '梁平', '武隆'],
    enStems: ['wanzhou', 'fuling', 'yuzhong', 'dadukou', 'jiangbei', 'shapingba', 'jiulongpo', 'nan\'an', 'nanan', 'beibei', 'qijiang', 'dazu', 'yubei', 'banan', 'qianjiang', 'changshou', 'jiangjin', 'hechuan', 'yongchuan', 'nanchuan', 'bishan', 'tongliang', 'tongnan', 'rongchang', 'kaizhou', 'liangping', 'wulong'],
    aliases: ['重庆', '重庆市', 'chongqing', 'chongqing shi'],
  },
  {
    zh: '广州', en: 'Guangzhou', country: 'CN', lat: 23.1291, lng: 113.2644, km: 70,
    zhStems: ['越秀', '荔湾', '海珠', '天河', '白云', '黄埔', '番禺', '花都', '南沙', '从化', '增城'],
    enStems: ['yuexiu', 'liwan', 'haizhu', 'tianhe', 'baiyun', 'huangpu', 'panyu', 'huadu', 'nansha', 'conghua', 'zengcheng'],
    aliases: ['广州', '广州市', 'guangzhou', 'canton'],
  },
  {
    zh: '深圳', en: 'Shenzhen', country: 'CN', lat: 22.5431, lng: 114.0579, km: 60,
    zhStems: ['福田', '罗湖', '南山', '盐田', '宝安', '龙岗', '龙华', '坪山', '光明', '大鹏新'],
    enStems: ['futian', 'luohu', 'nanshan', 'yantian', "bao'an", 'baoan', 'longgang', 'longhua', 'pingshan', 'guangming', 'dapeng new', 'dapeng'],
    aliases: ['深圳', '深圳市', 'shenzhen'],
  },
  {
    zh: '杭州', en: 'Hangzhou', country: 'CN', lat: 30.2741, lng: 120.1551, km: 70,
    zhStems: ['上城', '拱墅', '西湖', '滨江', '萧山', '余杭', '临平', '钱塘', '富阳', '临安'],
    enStems: ['shangcheng', 'gongshu', 'xihu', 'binjiang', 'xiaoshan', 'yuhang', 'linping', 'qiantang', 'fuyang', "lin'an", 'linan'],
    aliases: ['杭州', '杭州市', 'hangzhou'],
  },
  {
    zh: '纽约', en: 'New York', country: 'US', lat: 40.7128, lng: -74.006, km: 40,
    aliases: [
      'new york', 'new york city', 'nyc', 'city of new york',
      'manhattan', 'brooklyn', 'queens', 'bronx', 'the bronx', 'staten island',
      'new york county', 'kings county', 'queens county', 'bronx county', 'richmond county',
      '纽约', '纽约市', '曼哈顿', '布鲁克林', '皇后区', '布朗克斯', '布朗克斯区', '史泰登岛',
    ],
  },
];

const ZH_SUFFIX = /(新区|区|县)$/;
const EN_SUFFIX = /\s+(new\s+)?(district|qu)$/i;

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2
    + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function matches(e: RollupEntry, raw: string): boolean {
  const lower = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  if (e.aliases?.includes(lower)) return true;
  if (ZH_SUFFIX.test(raw)) {
    const stem = raw.replace(ZH_SUFFIX, '');
    if (e.zhStems?.includes(stem)) return true;
    // 浦东新区 → 浦东新 is listed; 滨海新区 likewise.
    if (e.zhStems?.includes(raw.replace(/区$/, ''))) return true;
  }
  if (EN_SUFFIX.test(lower)) {
    const stem = lower.replace(EN_SUFFIX, '').trim();
    if (e.enStems?.includes(stem)) return true;
  }
  return false;
}

/**
 * The city a saved place name belongs to, when it is a known district, borough
 * or another spelling of that city; null when the name is already a city we do
 * not list (it is then kept as it is).
 *
 * `country` is the saved country code (or null when unknown); `lat`/`lng` the
 * point, if known. Either one disagreeing keeps the name as it is.
 */
export function rollUpCity(
  name: string,
  opts: { country?: string | null; lat?: number | null; lng?: number | null } = {},
): CityRollupTarget | null {
  const raw = name?.trim();
  if (!raw) return null;
  for (const e of ENTRIES) {
    if (!matches(e, raw)) continue;
    if (opts.country && opts.country.toUpperCase() !== e.country) continue;
    if (opts.lat != null && opts.lng != null && Number.isFinite(opts.lat) && Number.isFinite(opts.lng)
      && distanceKm(opts.lat, opts.lng, e.lat, e.lng) > e.km) continue;
    const { zh, en, country, lat, lng, km } = e;
    return { zh, en, country, lat, lng, km };
  }
  return null;
}

/** Whether a name is written in Chinese (then the rolled-up city is shown in Chinese too). */
export const isChineseName = (s: string) => /\p{Script=Han}/u.test(s);

/**
 * The city-level name to show for a saved place name: the rolled-up city in the
 * same script as the saved name (海淀区 → 北京, "Haidian District" → "Beijing",
 * Brooklyn → "New York"), or the name itself.
 */
export function cityLevelName(
  name: string,
  opts: { country?: string | null; lat?: number | null; lng?: number | null } = {},
): string {
  const hit = rollUpCity(name, opts);
  if (!hit) return name.trim();
  return isChineseName(name) ? hit.zh : hit.en;
}
