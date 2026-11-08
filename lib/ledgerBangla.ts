/** Offline ledger labels and phonetic rendering of names; original records stay unchanged. */
const phrases: Record<string, string> = {
  'M. M. Ali Shah Poultry Complex': 'এম. এম. আলী শাহ পোল্ট্রি কমপ্লেক্স',
  '43, Nuzrul Market (Ground Floor), Chawkbazar, Chittagong,': '৪৩, নজরুল মার্কেট (নিচতলা), চকবাজার, চট্টগ্রাম,',
  'Bangladesh. Ph:': 'বাংলাদেশ। ফোন:',
  'Customer Ledger': 'কাস্টমার লেজার', 'Print Date': 'প্রিন্টের তারিখ',
  'All Account Heads': 'সকল হিসাব খাত', 'Accounts Receivable': 'প্রাপ্য হিসাব',
  'Cash in Hand': 'হাতে নগদ', 'Balance B/D': 'প্রারম্ভিক জের', 'Closing Balance': 'সমাপনী জের',
  'Voucher_ID': 'ভাউচার নং', 'Date / Rate': 'তারিখ / দর', 'Particular / Qty': 'বিবরণ / পরিমাণ',
  'Cheque No.': 'চেক নং', 'Item Rate': 'পণ্যের দর', 'Item Name': 'পণ্যের নাম',
  'Period': 'সময়কাল', 'Balance': 'জের', 'Qty': 'পরিমাণ', 'DR': 'ডেবিট', 'CR': 'ক্রেডিট',
  'Asset': 'সম্পদ', 'To': 'প্রতি', 'By': 'দ্বারা',
};
const names: Record<string, string> = {
  ali: 'আলী', shah: 'শাহ', sumon: 'সুমন', saw: 'সও', sw: 'সও', pilkhana: 'পিলখানা',
  didar: 'দিদার', yunus: 'ইউনুস', chowbazar: 'চকবাজার', chawkbazar: 'চকবাজার',
  chakbazar: 'চকবাজার', chittagong: 'চট্টগ্রাম', abdul: 'আব্দুল', haq: 'হক',
  nadim: 'নাদিম', chicken: 'মুরগি', cash: 'নগদ', jan: 'জানু', feb: 'ফেব্রু', mar: 'মার্চ',
  apr: 'এপ্রিল', may: 'মে', jun: 'জুন', jul: 'জুলাই', aug: 'আগস্ট', sep: 'সেপ্টে',
  oct: 'অক্টো', nov: 'নভে', dec: 'ডিসে', auto: 'অটো', dipo: 'ডিপো',
};
const consonants: Record<string, string> = {
  kh: 'খ', gh: 'ঘ', ch: 'চ', sh: 'শ', th: 'থ', dh: 'ধ', ph: 'ফ', bh: 'ভ', ng: 'ং',
  k: 'ক', g: 'গ', c: 'ক', j: 'জ', t: 'ত', d: 'দ', n: 'ন', p: 'প', b: 'ব', m: 'ম',
  r: 'র', l: 'ল', s: 'স', h: 'হ', f: 'ফ', v: 'ভ', w: 'ও', y: 'য়', z: 'জ', q: 'ক', x: 'ক্স',
};
const vowels: Record<string, [string, string]> = {
  aa: ['আ', 'া'], ee: ['ঈ', 'ী'], oo: ['উ', 'ু'], ai: ['আই', 'াই'], ou: ['আউ', 'াউ'],
  a: ['আ', 'া'], e: ['এ', 'ে'], i: ['ই', 'ি'], o: ['ও', 'ো'], u: ['উ', 'ু'],
};
function phonetic(word: string): string {
  const lower = word.toLowerCase();
  if (names[lower]) return names[lower];
  let output = '', afterConsonant = false;
  for (let i = 0; i < lower.length;) {
    const pair = lower.slice(i, i + 2);
    const key = vowels[pair] || consonants[pair] ? pair : lower[i];
    if (vowels[key]) {
      output += vowels[key][afterConsonant ? 1 : 0];
      afterConsonant = false;
    } else {
      if (afterConsonant) output += '্';
      output += consonants[key] ?? key;
      afterConsonant = true;
    }
    i += key.length;
  }
  return output;
}
export function ledgerBangla(text: string): string {
  let result = text;
  for (const [english, bangla] of Object.entries(phrases).sort((a, b) => b[0].length - a[0].length)) {
    result = result.replace(new RegExp(`\\b${english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'gi'), bangla);
  }
  return result.replace(/[A-Za-z]+/g, phonetic).replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]);
}
