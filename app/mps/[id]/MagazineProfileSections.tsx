'use client';

import { secretariatNameToSlug } from '@/lib/secretariat-slug';
import PageSources from '../../components/PageSources';
import { companiesHouseUrl, companyNumberAsFiled } from '@/lib/companies-house';
import { shortDayMonthYear, shortMonthYear } from '@/lib/short-date';
import { useToday } from '@/app/components/useToday';
import { londonDay } from '@/lib/london-date';
import { pageview } from '@vercel/analytics';
import { billSummary } from '@/lib/bill-summary';
import StandardsFindings, { type ConductFinding } from './StandardsFindings';
import { pmqsLinks, type PmqsCounts } from '@/lib/pmqs-counts';

import { Fragment, isValidElement, useCallback, useEffect, useMemo, useRef, useState, useId } from 'react';
import { showNewResults } from '@/lib/show-new-results';
import Link from 'next/link';
import MoneyCountUp from '../../components/MoneyCountUp';
import { COMMITTEE_IDS } from '@/lib/committees';
import { sortTimeline, yearsLabel, type BackgroundEntry } from '@/lib/background-timeline';
import { careerTimeline, dateLabel, type CareerEntry } from '@/lib/career-timeline';
import BioPager from './BioPager';
import type { MpCareer } from '@/lib/mp-career';
import type { QuestionsSummary } from '@/lib/written-question-shared';

const MP_GRID_TOP = '-64px';
import { EC_DONATIONS_SEARCH } from '@/lib/ec-links';
import { donorPageSlug } from '@/lib/donor-slug';
import { notKeptHeading, notKeptStatus } from '@/lib/donation-kept';
import { exactPounds } from '@/lib/donation-money';
import PhoneTable from '../../components/PhoneTable';
import PhoneFolds, { SubFold } from '../../components/PhoneFolds';
import SpadAdvisersBlock from '../../components/SpadAdvisersBlock';
import AppgSource, { appgAmount } from '../../components/AppgSource';
import NoJsPager, { ShowAll } from '@/app/components/NoJsPager';

// MP page folds on phones (owner, 7 Nov 2026, PF2): every long list in a fold pages under 640px, with JavaScript on as well
// as off (NoJsPager always), so opening any one fold leaves the page at 10,000px or less. Rows of very different lengths
// (register entries, bill summaries) page by estimated height at 375px: about 36 characters a line of 25px.
const phoneRowPx = (...texts: (string | null | undefined)[]) => 40 + texts.reduce((px, s) => px + Math.ceil(((s ?? '').length || 1) / 36) * 25, 0);
import type { SpadRow, SpadReleaseRow } from '@/lib/spad-display';
import type { MpPetition, MpPetitionsAnswer } from '@/lib/mp-petitions';
import type { MpPetitionsTop } from '@/lib/petition-pages';
import { phoneUpTo, wideFrom } from '@/lib/breakpoints';
import { isLaw } from '@/lib/bill-status';
import '@/app/components/search-box-desk.css';

const COMMITTEE_ID_SET = new Set<number>(COMMITTEE_IDS);

export type ConstituencyFsm = { constituency: string | null; when: string; eligible: string; pupils: string; share: string; england: string | null; took: number | null; prev: { when: string; share: string } | null };
type SectionId = 'bio' | 'career' | 'contact' | 'voting' | 'bills' | 'house' | 'petitions' | 'edms' | 'interests' | 'roles' | 'earnings' | 'donations' | 'diary' | 'expenses';

// TEMPORARY: hide the Political Biography tab + section on every MP profile.
// Bios stay in the database untouched; this only stops them rendering. To
// restore, set to false (or delete this flag and the two guards referencing it).
const HIDE_POLITICAL_BIO = true;
// Exceptions: member ids whose biography has been reviewed and fact-checked and
// is approved to show even while bios are hidden site-wide.
// 5484 Sagal Abdi-Wali added 12 Oct 2026 (Holborn and St Pancras by-election).
const BIO_VISIBLE_MEMBER_IDS = new Set<number>([1427, 400, 3914, 420, 5099, 4263, 1587, 4038, 491, 4119, 4356, 4641, 4504, 4082, 4473, 1510, 4620, 632, 4359, 1446, 529, 5142, 5168, 5044, 4671, 5235, 5185, 5080, 5173, 5238, 4849, 5141, 5349, 4658, 5133, 5254, 4083, 5093, 5000, 5149, 5294, 5195, 5061, 5243, 5046, 4979, 5134, 4269, 1516, 5281, 5353, 4632, 4449, 4657, 5038, 5048, 4790, 4981, 5176, 4610, 146, 5181, 4764, 5344, 5205, 4061, 5076, 5196, 4046, 5193, 4480, 5293, 4436, 5143, 5291, 4125, 4523, 4799, 5109, 5118, 4572, 4040, 5244, 5155, 5116, 5245, 5237, 5276, 5025, 4871, 5306, 5113, 165, 4500, 5273, 4124, 1533, 1524, 1541, 193, 5010, 5172, 4651, 4243, 5282, 5184, 4382, 5339, 4621, 5270, 5126, 5092, 5106, 5360, 5218, 5348, 5151, 1489, 4212, 5075, 429, 5057, 5334, 5307, 5259, 5269, 5098, 4573, 4511, 5212, 5030, 5213, 5139, 1536, 5029, 4277, 4077, 5110, 415, 4822, 4870, 4788, 5183, 5174, 4595, 177, 5011, 5305, 4501, 4571, 5104, 5189, 5275, 449, 3973, 5167, 5059, 5289, 4510, 5192, 413, 5121, 4831, 4139, 3966, 5136, 4394, 5145, 5131, 5077, 5236, 5082, 5211, 4797, 5047, 4698, 5227, 5279, 4456, 5056, 5160, 5156, 4370, 1548, 5202, 5223, 4569, 4673, 5105, 5079, 5036, 5229, 5063, 5170, 178, 5127, 5342, 5081, 5115, 410, 5256, 5264, 5187, 5295, 5033, 5034, 4391, 5058, 4418, 5039, 4444, 5224, 4515, 4783, 5260, 5309, 4993, 5200, 1491, 5051, 5300, 4824, 4923, 5095, 5179, 5114, 5341, 5234, 5315, 5233, 5290, 5028, 1171, 5132, 4029, 5043, 5107, 4026, 5225, 4618, 5217, 5037, 5232, 5258, 5333, 5112, 5248, 4682, 5147, 5272, 483, 5031, 5166, 5124, 5129, 5251, 1579, 4126, 4753, 5323, 4654, 5130, 4617, 5162, 4520, 5137, 5228, 4676, 4464, 39, 40, 54, 55, 87, 152, 242, 249, 345, 350, 373, 1211, 1444, 1466, 1482, 1508, 1512, 1560, 1572, 1576, 3912, 3935, 3948, 3969, 3991, 3997, 4005, 4008, 4018, 4020, 4032, 4048, 4051, 4066, 4074, 4084, 4095, 4107, 4108, 4110, 4118, 4358, 4362, 4366, 4399, 4407, 4439, 4441, 4460, 4462, 4474, 4483, 4484, 4494, 4495, 4503, 4513, 4519, 4527, 4592, 4597, 4601, 4608, 4613, 4647, 4679, 4739, 4759, 4778, 4780, 4781, 4785, 4787, 4798, 4803, 4804, 4805, 4806, 4813, 4818, 4850, 4853, 4860, 4861, 4872, 4874, 4932, 5062, 5068, 5072, 5089, 5100, 5101, 5169, 5186, 5197, 5203, 5209, 5241, 5255, 5285, 5297, 5301, 5311, 5330, 5340, 5347, 5351, 5355, 5358, 188, 227, 4769, 4934, 5083, 5096, 5138, 5182, 5191, 5207, 5214, 5250, 5263, 5283, 5284, 5286, 5288, 5296, 5304, 5326, 5336, 5346, 5350, 5352, 163, 172, 206, 473, 1383, 3909, 3924, 3928, 4031, 4056, 4076, 4088, 4138, 4253, 4264, 4267, 4268, 4368, 4389, 4396, 4397, 4409, 4425, 4457, 4471, 4479, 4491, 4493, 4505, 4514, 4518, 4603, 4607, 4623, 4631, 4653, 4716, 4747, 4777, 4779, 4811, 4828, 4864, 4869, 4873, 4938, 4943, 4976, 5001, 5035, 5041, 5042, 5052, 5053, 5064, 5065, 5067, 5069, 5071, 5087, 5088, 5108, 5117, 5119, 5123, 5128, 5135, 5144, 5150, 5152, 5154, 5163, 5165, 5178, 5180, 5188, 5190, 5194, 5204, 5208, 5210, 5215, 5220, 5221, 5222, 5230, 5246, 5247, 5253, 5257, 5266, 5267, 5274, 5278, 5287, 5298, 5302, 5308, 5312, 5317, 5324, 5328, 5337, 5338, 5345, 5359, 185, 221, 467, 1409, 1440, 1447, 1593, 4131, 4320, 4360, 4371, 4403, 4475, 4521, 4630, 4736, 4743, 4786, 4827, 4846, 4857, 4858, 5085, 5091, 5102, 5125, 5158, 5161, 5177, 5249, 5262, 5268, 5277, 5280, 5314, 5319, 5320, 5356, 5403, 5447, 5449, 5484]); //Andy Burnham, John Healey, Shabana Mahmood, Yvette Cooper, Miatta Fahnbulleh, Lucy Powell, Pat McFadden, Heidi Alexander, Angela Eagle, Jonathan Reynolds, Angela Rayner, Alex Norris, Wes Streeting, Lisa Nandy, Louise Haigh, Ed Miliband, Ellie Reeves, Douglas Alexander, Stephen Kinnock, Chris Bryant, Alan Campbell, Abtisam Mohamed, Adam Jogee, Adam Thompson, Afzal Khan, Al Carns, Alan Gemmell, Alan Strickland, Alex Baker, Alex Ballinger, Alex Davies-Jones, Alex Mayer, Alex McIntyre, Alex Sobel, Alice Macdonald, Alison Hume, Alison McGovern, Alison Taylor, Alistair Strathern, Amanda Hack, Amanda Martin, Andrew Cooper, Andrew Lewin, Andrew Pakes, Andrew Ranger, Andrew Western, Andy MacNae, Andy McDonald, Andy Slaughter, Anna Dixon, Anna Gelderd, Anna McMorrin, Anna Turley, Anneliese Dodds, Anneliese Midgley, Antonia Bance, Apsana Begum, Ashley Dalton, Baggy Shanker, Bambos Charalambous, Barry Gardiner, Becky Gittins, Bell Ribeiro-Addy, Ben Coleman, Ben Goldsborough, Bill Esterson, Blair McDougall, Brian Leishman, Bridget Phillipson, Callum Anderson, Carolyn Harris, Cat Eccles, Cat Smith, Catherine Atkinson, Catherine Fookes, Catherine McKinnell, Catherine West, Charlotte Nichols, Chris Bloore, Chris Curtis, Chris Elmore, Chris Evans, Chris Hinchliff, Chris Kane, Chris McDonald, Chris Murray, Chris Vince, Chris Ward, Chris Webb, Christian Wakeford, Claire Hazelgrove, Claire Hughes, Clive Efford, Clive Lewis, Connor Naismith, Dame Chi Onwurah, Dame Diana Johnson, Dame Meg Hillier, Dame Nia Griffith, Dame Siobhain McDonagh, Damien Egan, Dan Aldridge, Dan Carden, Dan Jarvis, Dan Tomlinson, Daniel Francis, Daniel Zeichner, Danny Beales, Darren Jones, Darren Paffey, Dave Robertson, David Baines, David Burton-Sampson, David Pinto-Duschinsky, David Smith, David Taylor, David Williams, Dawn Butler, Debbie Abrahams, Deirdre Costigan, Derek Twigg, Douglas McAllister, Allison Gardner, Beccy Cooper, Jeevun Sandher, Lauren Sullivan, Marie Tidball, Rosena Allin-Khan, Rupa Huq, Scott Arthur, Simon Opher, Zubir Ahmed, Emily Darlington, Emily Thornberry, Emma Foody, Emma Lewell, Emma Reynolds, Euan Stainbank, Fabian Hamilton, Feryal Clark, Florence Eshalomi, Fleur Anderson, Frank McNally, Fred Thomas, Gareth Snell, Gareth Thomas, Gen Kitchen, Georgia Gould, Gerald Jones, Gill Furniss, Gill German, Gordon McKee, Graeme Downie, Graham Stringer, Grahame Morris, Gregor Poynton, Gurinder Singh Josan, Harpreet Uppal, Helen Hayes, Helena Dollimore, Hilary Benn, Henry Tufnell, Ian Byrne, Ian Lavery, Ian Murray, Imogen Walker, Imran Hussain, Irene Campbell, Jack Abbott, Jacob Collier, Jade Botterill, Jake Richards, James Asser, James Murray, James Naish, Janet Daby, Jas Athwal, Jayne Kirkham, Jeff Smith, Jen Craft, Jenny Riddell-Carpenter, Jess Asato, Jess Phillips, Jessica Morden, Jessica Toale, Jim Dickson, Jim McMahon, Jo Platt, Jo White, Joani Reid, Jodie Gosling, Joe Powell, Johanna Baxter, John Grady, John McDonnell, John Slinger, John Whitby, Joe Morris, Jon Pearce, Jon Trickett, Jonathan Davies, Jonathan Hinder, Josh Dean, Josh Fenton-Glynn, Josh MacAlister, Josh Newbury, Judith Cummins, Juliet Campbell, Justin Madders, Kanishka Narayan, Karin Smyth, Kate Dearden, Kate Osamor, Kate Osborne, Katie White, Katrina Murray, Keir Mather, Kenneth Stevenson, Kerry McCarthy, Kevin Bonavia, Kevin McKenna, Kim Johnson, Kim Leadbeater, Kirith Entwistle, Kirsteen Sullivan, Kirsty McNeill, Laura Kyrke-Smith, Laurence Turner, Lee Barron, Lee Pitcher, Leigh Ingham, Lewis Atkinson, Liam Byrne, Liam Conlon, Lilian Greenwood, Lillian Jones, Linsey Farnsworth, Liz Kendall, Lizzi Collinge, Liz Twist, Lloyd Hatton, Lola McEvoy, Lorraine Beavers, Louise Sandher-Jones, Lucy Rigby, Luke Akehurst, Luke Murphy, Luke Pollard, Luke Myer, Margaret Mullane, Maria Eagle, Mark Ferguson, Mark Sewards, Markus Campbell-Savours, Martin McCluskey, Martin Rhodes, Mary Creagh, Mary Glindon, Mary Kelly Foy, Matt Bishop, Matt Rodda, Matt Turmaine, Matt Western, Matthew Patrick, Matthew Pennycook, Maureen Burke, Maya Ellis

// Sections under 640px (owner, 4 Nov 2026), in this order, each folded. Two hold more than one tab. Diary is not in the
// owner's list; it follows Roles so that nothing is lost.
const PHONE_FOLDS: Array<{ id: string; label: string; sections: SectionId[] }> = [
  { id: 'voting', label: 'Voting record', sections: ['voting'] },
  { id: 'interests', label: 'Registered interests', sections: ['interests'] },
  { id: 'earnings', label: 'Earnings', sections: ['earnings'] },
  { id: 'donations', label: 'Donations', sections: ['donations'] },
  { id: 'expenses', label: 'Expenses', sections: ['expenses'] },
  { id: 'activity', label: 'Parliamentary activity', sections: ['house', 'edms', 'petitions', 'bills'] },
  { id: 'roles', label: 'Roles', sections: ['roles'] },
  { id: 'diary', label: 'Diary', sections: ['diary'] },
  { id: 'background', label: 'Background and biography', sections: ['career', 'bio'] },
  { id: 'contact', label: 'Contact', sections: ['contact'] },
];
const PHONE_MAX = 767; // the MP page folds under 768px, as every page does (T1-768, 11 Nov 2026; 639 before)

const ALL_SECTIONS: Array<{ id: SectionId; label: string; rotate: string }> = [
  { id: 'bio',       label: 'POLITICAL BIO',    rotate: '0.1deg' },
  { id: 'career',    label: 'BACKGROUND',       rotate: '-0.12deg' },
  { id: 'contact',   label: 'CONTACT',          rotate: '-0.1deg' },
  { id: 'voting',    label: 'VOTING RECORD',    rotate: '0.15deg' },
  { id: 'bills',     label: 'BILLS SPONSORED',  rotate: '-0.2deg' },
  { id: 'house',     label: 'IN THE HOUSE',     rotate: '0.12deg' },
  { id: 'petitions', label: 'PETITIONS',        rotate: '-0.1deg' },
  { id: 'edms',      label: 'EARLY DAY MOTIONS', rotate: '0.1deg' },
  { id: 'interests', label: 'INTERESTS',        rotate: '0.1deg' },
  { id: 'roles',     label: 'ROLES',            rotate: '-0.15deg' },
  { id: 'earnings',  label: 'EARNINGS',         rotate: '0.2deg' },
  { id: 'donations', label: 'DONATIONS',        rotate: '-0.15deg' },
  { id: 'diary',     label: 'DIARY',            rotate: '0.1deg' },
  { id: 'expenses',  label: 'EXPENSES',         rotate: '-0.1deg' },
];

type Vote = { id: number; division_title: string; division_date: string; vote_type: string; is_rebellion?: boolean; bill_id?: number | null; division_id?: number | null; division_date_only?: string | null; division_number?: number | null; is_si?: boolean };
type Bill = { id: number; title: string; status?: string | null; current_stage?: string | null; description?: string | null; long_title?: string | null; is_act?: boolean | null; last_update?: string | null };
type ChildInterest = { id?: number; interest?: string | null };
type Interest = { category_name: string; interest_text: string | null; child_interests?: ChildInterest[] | null };
type ActivityMetrics = {
  divisions_voted: number | null;
  divisions_total: number | null;
  attendance_pct: number | string | null;
  rebellions_total: number | null;
  rebellion_rate_pct: number | string | null;
  speeches_year: number | null;
  questions_year: number | null;
};
export type MinisterMeeting = {
  id: number;
  minister_name: string | null;
  minister_dept: string | null;
  meeting_date: string | null;
  organisation: string | null;
  purpose: string | null;
  quarter: string | null;
  enriched_description?: string | null;
  source_publication_slug?: string | null;
};
export type MinisterHospitality = {
  id: number;
  minister_name: string | null;
  minister_dept: string | null;
  hospitality_date: string | null;
  donor: string | null;
  description: string | null;
  value: string | null;
  quarter: string | null;
  source_publication_slug?: string | null;
};
type DonorOtherRecipients = {
  donor_name: string;
  recipients: Array<{ recipient: string; total: number }>;
};

type AppgEntry = {
  slug: string;
  title: string;
  purpose: string | null;
  category: string | null;
  secretariat: string | null;
  secretariat_url: string | null;
  registrable_benefits: string | null;
  website_url: string | null;
  role: string | null;
  funders: Array<{
    appg_slug: string;
    source: string;
    description: string | null;
    value_band: string | null;
    value_exact?: number | string | null;
    ecMatch?: { totalAmount: number; donationCount: number } | null;
  }>;
};

type SectorCrossRefEntry = {
  key: string;
  label: string;
  colour: string;
  votes: Array<{
    id: number;
    division_title: string | null;
    division_date: string | null;
    division_date_only: string | null;
    division_number: number | null;
    vote_type: string;
    is_rebellion: boolean | null;
    division_id: number | null;
  }>;
};

// Pure-regex sector tagger — matches donor names against well-known
// industry keywords. Not exhaustive; meant to surface the obvious
// 'this donor is in sector X' so a reader can spot pattern.
const SECTOR_PATTERNS: Array<{ key: string; label: string; re: RegExp; colour: string }> = [
  { key: 'tradeunion', label: 'Trade union', re: /\b(unite the union|unite$|unison|gmb|usdaw|cwu|aslef|nasuwt|nut|nutuc|tuc|fbu|prospect|equity|musicians.{0,5}union|writers.{0,5}guild|community union|fda union|napo|nuj|nautilus|pcs|rmt|tssa|ucu|bda)\b/i, colour: '#a64030' },
  { key: 'property',   label: 'Property',   re: /\b(properties|property|estates|developments|homes ltd|housing|real estate|landlord|land ltd|builders|construction)\b/i, colour: '#5e3a14' },
  { key: 'finance',    label: 'Finance',    re: /\b(capital|partners|investments?|hedge|fund management|asset management|equity|holdings|securities|wealth|private bank|sovereign)\b/i, colour: '#1a4666' },
  { key: 'gambling',   label: 'Gambling',   re: /\b(gambling|bet365|bookmakers?|paddy power|ladbrokes|coral|william hill|casino|bingo|betting|wagering|lottery)\b/i, colour: '#7a4a16' },
  { key: 'defence',    label: 'Defence',    re: /\b(defence|defense|arms|aerospace|missile|naval systems|bae|qinetiq|babcock|leonardo|raytheon|lockheed)\b/i, colour: '#3b3b3b' },
  { key: 'energy',     label: 'Oil & gas',  re: /\b(oil|petroleum|gas ltd|shell|bp\s|exxon|chevron|drilling|exploration|lng|coal)\b/i, colour: '#222' },
  { key: 'media',      label: 'Media',      re: /\b(media|publishing|newspapers?|press ltd|broadcast|telegraph|times newspapers|news uk|news group|daily mail|guardian media|reach plc)\b/i, colour: '#444' },
  { key: 'pharma',     label: 'Pharma',     re: /\b(pharma|biotech|pharmaceuticals?|astrazeneca|gsk|glaxo|life sciences|medicines|vaccines|biopharma)\b/i, colour: '#4a8a3a' },
  { key: 'tech',       label: 'Tech',       re: /\b(technologies|technology|software|systems ltd|digital ltd|ai labs|data labs|microsoft|google|amazon|meta platforms|apple inc)\b/i, colour: '#005b8a' },
  { key: 'tobacco',    label: 'Tobacco',    re: /\b(tobacco|vape|vaping|imperial brands|british american tobacco|bat plc|philip morris|nicotine)\b/i, colour: '#8b4513' },
  { key: 'crypto',     label: 'Crypto',     re: /\b(crypto|coin ltd|bitcoin|blockchain|digital asset|web3|defi)\b/i, colour: '#704214' },
];

function sectorFor(donorName: string): { label: string; colour: string } | null {
  for (const s of SECTOR_PATTERNS) {
    if (s.re.test(donorName)) return { label: s.label, colour: s.colour };
  }
  return null;
}

type Donation = {
  id: number;
  donor_name: string | null;
  donor_type: string | null;
  donor_status?: string | null;
  amount: number | string | null;
  cash_value?: number | string | null;
  non_cash_value?: number | string | null;
  accepted_date: string | null;
  received_date: string | null;
  reported_date: string | null;
  published_date?: string | null;
  dealt_with_date?: string | null;
  nature: string | null;
  recipient_type: string | null;
  manner_in_which_made?: string | null;
  purpose_of_visit?: string | null;
  position_standing_for?: string | null;
  campaigning_name?: string | null;
  accounting_unit_name?: string | null;
  donation_action?: string | null;
  reporting_period_name?: string | null;
  reporting_period_type?: string | null;
  is_aggregation?: boolean | null;
  is_bequest?: boolean | null;
  is_sponsorship?: boolean | null;
  is_anonymous?: boolean | null;
  is_irish_source?: boolean | null;
  is_reported_pre_poll?: boolean | null;
  returned_date?: string | null;
  impermissibility_reason?: string | null;
  attempted_concealment?: boolean | null;
  concealment_details?: string | null;
  trust_name?: string | null;
  trust_creator_name?: string | null;
  trust_creator_status?: string | null;
  trust_created_date?: string | null;
  company_registration_number?: string | null;
  addr_line1?: string | null;
  addr_town?: string | null;
  addr_postcode?: string | null;
  addr_country?: string | null;
  explanatory_notes?: string | null;
  ec_ref?: string | null;
};
// endReason: how a break in membership began, in plain words (lib/commons-representations).
type Representation = { name: string; startDate: string; endDate?: string | null; endReason?: string | null };
type PartyHistoryEntry = { party?: string; name?: string; startDate?: string; endDate?: string | null };
type ExpenseSummary = {
  year: number;
  total_spend: number | null;
  office_spend?: number | null;
  staffing_spend?: number | null;
  accommodation_spend?: number | null;
  travel_subsistence_spend?: number | null;
  other_costs_spend?: number | null;
  winding_up_spend?: number | null;
};
type ExpenseClaim = {
  claim_number?: string | null;
  year: number;
  claim_date: string | null;
  category: string | null;
  cost_type: string | null;
  short_description: string | null;
  details?: string | null;
  amount_claimed?: number | null;
  amount_paid: number | null;
  amount_not_paid?: number | null;
  amount_repaid?: number | null;
  status: string | null;
  reason_if_not_paid?: string | null;
  journey_from?: string | null;
  journey_to?: string | null;
  mileage?: number | null;
  nights?: number | null;
};
type Earnings = {
  base: number;
  base_source: string | null;          // "IPSA, from 1 April 2026" (ministerial_salary_rates, N1)
  ministerial: number;                 // the claimed salary, 0 if none
  ministerial_text: string | null;     // "£67,505 (claimed; entitled to £75,170). Source: GOV.UK, September 2026, …"
  ministerial_pending: boolean;        // holds a post not yet filed under a GOV.UK category
  ministerial_label: string | null;
  outside: number;
  outside_claim_count: number;
  outside_source_count: number;
  personal_total: number;
  public_spend: number;
  public_spend_year: number | null;
};
type Contact = {
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  twitter?: string | null;
  address_line1?: string | null;
  postcode?: string | null;
  /** The constituency's local council (HT1), when the seat lies in exactly one. */
  council?: { href: string; label: string } | null;
} | null;

type CommitteeMembership = {
  committee_id: number;
  committee_name: string | null;
  role: string | null;
  start_date: string | null;
  end_date: string | null;
};

interface Props {
  memberId: number;
  paragraphs: string[];
  contact: Contact;
  votes: Vote[];
  /** Total vote count across all pages — for the "N divisions recorded" line. */
  totalVotes?: number;
  /** 1-indexed current page within the voting tab. */
  votePage?: number;
  /** Page size for the voting tab. Pagination derives totalPages from this. */
  votesPerPage?: number;
  /** When set (via ?section= on the URL), opens the named section on mount. */
  initialSection?: string | null;
  /** Server-evaluated search term applied to the voting record's titles. */
  voteQuery?: string;
  sponsoredBills: Bill[];
  interests: Interest[];
  /** Entries no longer on the register (is_current false), newest last listing first; never in the headline figures. */
  formerInterests?: Array<{ category_name: string; interest_text: string | null; last_seen_date: string | null }>;
  donations?: Donation[];
  donorOtherRecipients?: DonorOtherRecipients[];
  sectorCrossRef?: SectorCrossRefEntry[];
  constituencyDonations?: Donation[];
  appgs?: AppgEntry[];
  /** The Electoral Commission cross check of APPG funders failed for this render (page.tsx); shows one line instead. */
  appgDonorCheckFailed?: boolean;
  ministerMeetings?: MinisterMeeting[];
  /** The London day the server rendered the page (F07, ENTRY 134): the first render's 'today', so the HTML and the browser match. */
  renderedOn?: string;
  ministerHospitality?: MinisterHospitality[];
  /** Special advisers this minister appointed (Cabinet Office named list), shown in Roles. */
  spadAdvisers?: { release: SpadReleaseRow; rows: SpadRow[]; interests?: Record<string, { total: number; recusals: number }>; leftOn?: Record<string, string | null>; ministerName: string; gender: string | null } | null;
  conductFindings?: ConductFinding[];
  /** 'Standards cases: N (M rectified)' and its /standards#<slug> link (lib/standards-cases.ts standardsLine, worked out on
      the server in MpDossier); null for an MP with none. Shown as the side menu's 'Standards' item (Cowork ENTRY 409). */
  standards?: { text: string; href: string } | null;
  career?: MpCareer | null; // Political career (PC1): mp_biography.career_parliament and career_research, lib/mp-career.ts
  // MP1 (owner, 7 Nov 2026): the blocks that sat below the sections, now parts of them. Rendered on the server and passed in.
  votingAll?: number;                 // votes in both sources: the record above and Hansard, October 2004 to March 2016
  votingArchive?: React.ReactNode;    // the total, every vote by year and the archive's notes (HistoricRecord.tsx)
  earlierRegisters?: React.ReactNode; // the register history (HistoricRecord.tsx)
  earlierRegistersCount?: number;
  constituencyPetitions?: { top: MpPetitionsTop; gss: string; constituency: string | null } | null;
  /** Free school meals in the constituency (ENTRY 303), shown in Contact under the local council. */
  constituencyFsm?: ConstituencyFsm | null;
  activity?: ActivityMetrics | null;
  /** Recent Hansard chamber contributions (Members API ContributionSummary). */
  contributions?: Contribution[];
  /** Commons written questions (lib/mp-written-questions.ts): count, first date and the newest five; null when unread. */
  writtenQuestions?: QuestionsSummary | null;
  pmqsQuestions?: PmqsCounts;
  /** Votes against most of their party (is_rebellion, from the party on the day of the
      vote): since the July 2024 election, the aye/no votes cast in that time, and across
      all the votes we hold. Same rule as the party whip page. */
  rebellions?: { sinceElection: number; votesSinceElection: number; allVotes: number };
  /** Party slug for the full-rebellion-analysis link to /parties/<slug>/whip. */
  partyWhipSlug?: string | null;
  bio: {
    representations?: Representation[];
    government_posts?: Array<{ name: string }>;
    opposition_posts?: Array<{ name: string }>;
    committee_memberships?: Array<{ id?: number; name?: string } | string>;
    party_history?: PartyHistoryEntry[];
    occupation_before_politics?: string | null;
    career_history?: Array<{ role: string; organisation?: string | null; period?: string | null; detail?: string | null }> | null;
    education?: string[] | null;
    career_background?: string | null;
    /** Sourced Background timeline (mp_biography.background_timeline, lib/background-timeline.ts) and its check date. */
    background_timeline?: BackgroundEntry[] | null;
    background_last_checked?: string | null;
    /** Visibility switch (mp_biography.bio_visible). Replaces the code list below. */
    bio_visible?: boolean | null;
    /** Named sources behind the written biography: [{ title, url, supports }]. */
    bio_sources?: Array<{ title: string; url?: string | null; supports?: string | null }> | null;
    /** Date the written biography was last fully fact-checked (YYYY-MM-DD). */
    bio_last_reviewed?: string | null;
  } | null;
  earnings: Earnings;
  declaredDonations?: { total: number; entryCount: number; asOf: string | null };
  expenses: ExpenseSummary[];
  /** Individual claims; when not given, the Expenses tab fetches them from /api/mps/[id]/expenses on first open. */
  expensesDetail?: ExpenseClaim[];
  committeeMemberships?: CommitteeMembership[];
  // Opt-in (landing page only): float the sidebar with a JS scroll handler instead of
  // CSS position: sticky, so it survives a transformed ancestor (the tilted folder).
  // Default off — the live MP profile pages keep their native CSS sticky.
  jsSticky?: boolean;
  // Visual zoom applied to this component by the parent (so the JS sticky can convert
  // viewport px into the element's local px). 1 = no zoom.
  stickyScale?: number;
  // Landing page only: abbreviate the expenses column headers and drop any breakdown
  // column that is zero across every year, so the table fits a narrow folder.
  compactExpenses?: boolean;
  /** Whether the constituency has any petitions (10,000+ signatures only); the tab loads them from
      /api/mps/[id]/petitions when opened (owner, 30 Oct 2026, cache Stage 2a part 4). */
  petitionsAvailable?: boolean;
  /** Early Day Motions this MP started and signed (withdrawn signatures excluded). */
  edms?: MpEdms | null;
  /** "Last updated <day month year>" under the sections whose table lib/data-freshness.ts tracks (owner, 1 Nov 2026). */
  lastUpdated?: Partial<Record<SectionId, string>>;
}

export type MpReports = { items: { href: string; headline: string; date: string; readingLabel: string; summary: string }[]; total: number; memberId: number; mpName: string };

type ConstituencyPetition = MpPetition;

type MpEdmEntry = {
  id: number;
  title: string;
  uin: string | null;
  dateTabled: string;
  signatureCount: number;
  withdrawn: boolean;
  isPrayer: boolean;
  isAmendment: boolean;
  signedAt: string | null;
  role: 'started' | 'sponsor' | 'signed';
};

type MpEdms = {
  startedCount: number;
  signedCount: number;
  started: MpEdmEntry[];
  signed: MpEdmEntry[];
  lastUpdated: string | null;
};

type Contribution = {
  debate_title: string | null;
  sitting_date: string | null;
  section: string | null;
  house: string | null;
  speech_count: number;
  question_count: number;
  intervention_count: number;
  answer_count: number;
  statement_count: number;
  total_contributions: number;
  hansard_url: string | null;
};

// IPSA financial year keys ("24_25") as readers write them ("2024/25"). The key itself stays as stored.
const fmtExpenseYear = (y: number | string): string => {
  const m = /^(\d{2}|\d{4})_(\d{2})$/.exec(String(y));
  return m ? `${m[1].length === 2 ? `20${m[1]}` : m[1]}/${m[2]}` : String(y);
};

const fmtMoney = (n: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n || 0);

const fmtDate = (s?: string | null) =>
  s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : '';

// Background tab (24 Oct 2026): the timeline's phase headings, in order, and the entry layout. Compact layout (owner,
// 31 Oct 2026): one line per entry where it fits, "<years> <title>, <organisation>", wrapping on narrow screens, with
// the detail directly underneath; no dividers, about 8 px between entries. Sources are not shown per entry (owner,
// 2 Nov 2026): one closed "Sources (N)" fold-out under the timeline lists each distinct source once.
const TIMELINE_PHASES: Array<{ phase: BackgroundEntry['phase']; heading: string }> = [
  { phase: 'education', heading: 'Education' },
  { phase: 'career', heading: 'Career' },
  { phase: 'politics', heading: 'Into politics' },
];
const backgroundLabel: React.CSSProperties = { fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: '#7a1612', fontWeight: 'bold', marginBottom: '6px' };
function TimelineEntry({ entry, last }: { entry: BackgroundEntry; last: boolean }) {
  const years = yearsLabel(entry.start, entry.end);
  return (
    <div className="og-read" style={{ marginBottom: last ? 0 : '8px', fontSize: '15px', lineHeight: '24px', overflowWrap: 'anywhere' }}>
      <div>
        {years && <strong style={{ fontFamily: 'monospace', marginRight: '0.6em' }}>{years}</strong>}
        <strong>{entry.title}</strong>
        {entry.organisation && <>, {entry.organisation}</>}
      </div>
      {entry.detail && <div>{entry.detail}</div>}
    </div>
  );
}
// The tab that holds an element on the page (TB2): a section in a shared fold is a [data-section-block], and a fold
// holding one section has that section's id as its data-fold. null when the element is in no tab.
function tabOfElement<T extends string>(el: Element | null, valid: Set<T>): T | null {
  const block = el?.closest<HTMLElement>('[data-section-block]')?.dataset.sectionBlock;
  if (block && valid.has(block as T)) return block as T;
  const fold = el?.closest<HTMLElement>('[data-fold]')?.dataset.fold;
  return fold && valid.has(fold as T) ? (fold as T) : null;
}

// Roles (CH1, owner, 8 Nov 2026: "Hide, move 2 extras"): the Political career folder is no longer shown, as it repeated
// Roles, Bills sponsored and the biography. Its two details found nowhere else move here, from the same stored records
// (mp_biography.career_parliament and career_research, lib/mp-career.ts; the nightly career sync is unchanged):
// the dates of each government and opposition post, each spell where a post was held more than once, and elections
// contested but not won.
// Each spell newest first: "since 20 July 2026" while it is held (CH1a), "9 June 2009 to 13 October 2009" once it ended.
const postDates = (entries: CareerEntry[], kind: 'Government post' | 'Opposition post', name: string) =>
  entries
    .filter((e) => e.group === 'posts' && e.detail === kind && e.title.trim() === name.trim() && e.start)
    .map((e) => ({ start: e.start as string, text: !e.end || e.end === 'present' ? `since ${dateLabel(e.start as string)}` : `${dateLabel(e.start as string)} to ${dateLabel(e.end)}` }))
    .sort((a, b) => b.start.localeCompare(a.start));
// Posts by their latest start, most recent first, so a post held now is at the top (CH1a); posts with no dates keep their
// stored order after the dated ones.
const newestFirst = <T extends { spells: Array<{ start: string }> }>(posts: T[]) =>
  posts.map((p, i) => ({ p, i, key: p.spells[0]?.start ?? '' }))
    .sort((a, b) => (a.key && b.key ? b.key.localeCompare(a.key) || a.i - b.i : a.key ? -1 : b.key ? 1 : a.i - b.i))
    .map(({ p }) => p);
// "Contested Wycombe, not elected" (PCL3, owner, 8 Nov 2026): the day is not repeated in the title; it shows on the
// dates line under it, as for seats. A title still in PCL2's dated wording is shown without its date too.
function contestTitle(e: CareerEntry): string {
  const place = e.title.match(/^Contested (.+?), (?:\d{1,2} [A-Z][a-z]+ \d{4}, )?not elected$/)?.[1];
  return place ? `Contested ${place}, not elected` : e.title;
}

// "24 October 2026" from a stored YYYY-MM-DD date, read from its parts so the day never shifts with the time zone.
const DAY_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function dayMonthYear(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[3])} ${DAY_MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}

// The "Updated" line under a section heading (owner, 1 Nov 2026); nothing when there is no date.
function SectionUpdated({ date }: { date?: string }) {
  if (!date) return null;
  return <p className="og-record-date" style={{ fontSize: '15px', color: '#14100d', margin: '-16px 0 20px' }}>Updated {date}</p>;
}

const sectionH2: React.CSSProperties = {
  fontSize: '26px',
  fontWeight: 'bold',
  marginBottom: '24px',
  color: '#14100d',
  fontFamily: 'var(--font-special-elite), monospace',
  transform: 'rotate(-0.2deg)',
  textShadow: '0.5px 0.5px 0px rgba(0,0,0,0.15)',
};

const sectionH3: React.CSSProperties = {
  fontSize: '18px',
  fontWeight: 'bold',
  marginTop: '24px',
  marginBottom: '12px',
  color: '#14100d',
  fontFamily: 'var(--font-special-elite), monospace',
};

const inkLink: React.CSSProperties = { color: '#7a1612', textDecoration: 'underline' };
const inkDivider = '1px dashed rgba(20,16,13,0.2)';

const thStyle: React.CSSProperties = {
  padding: '6px 4px',
  fontSize: '15px',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
};

const callP: React.CSSProperties = {
  margin: 0,
  marginBottom: '10px',
  fontFamily: 'var(--font-special-elite), monospace',
  fontSize: '15px',
  lineHeight: 1.65,
};

const callPLast: React.CSSProperties = { ...callP, marginBottom: 0 };

const pillStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '1px 6px',
  fontSize: '15px',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  fontFamily: 'var(--font-special-elite), monospace',
  background: 'transparent',
  // Pills wrap (owner, 31 Oct 2026) so the Donor and Payer columns can shrink on narrow phones: a long pill such as
  // "Unincorporated Association" kept the donor table 61 px past the column on /mps/4804 at 375 px.
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  maxWidth: '100%',
};

// Link to our own in-house debate page (we never link out). The debate GUID
// is carried in the stored Hansard API link; /debates/[guid] renders the
// transcript inside the site.
function debateUrl(c: Contribution): string | null {
  const guid = c.hansard_url?.match(/Debate\/([0-9A-Fa-f-]+)\.json/i)?.[1];
  return guid ? `/debates/${guid.toUpperCase()}` : null;
}

// Hansard debate titles are shown as recorded, hyphens included (owner, 31 Oct 2026: the no hyphen rule is for
// opengovt's own wording only).

export default function MagazineProfileSections({
  memberId,
  paragraphs,
  contact,
  votes,
  totalVotes,
  votePage = 1,
  votesPerPage = 20,
  initialSection = null,
  voteQuery = '',
  sponsoredBills,
  interests,
  formerInterests = [],
  declaredDonations = { total: 0, entryCount: 0, asOf: null },
  donations = [],
  donorOtherRecipients = [],
  sectorCrossRef = [],
  constituencyDonations = [],
  appgs = [],
  appgDonorCheckFailed = false,
  ministerMeetings: ministerMeetingsAll = [],
  ministerHospitality = [],
  renderedOn,
  spadAdvisers = null,
  conductFindings = [],
  standards = null,
  career = null,
  votingAll,
  votingArchive = null,
  earlierRegisters = null,
  earlierRegistersCount = 0,
  constituencyPetitions = null,
  constituencyFsm = null,
  activity = null,
  contributions = [],
  writtenQuestions = null,
  pmqsQuestions = { asked: 0, prime_minister: 0, standing_in: 0 },
  rebellions = { sinceElection: 0, votesSinceElection: 0, allVotes: 0 },
  partyWhipSlug = null,
  bio,
  earnings,
  expenses,
  expensesDetail,
  committeeMemberships = [],
  jsSticky = false,
  stickyScale = 1,
  compactExpenses = false,
  petitionsAvailable = false,
  edms = null,
  lastUpdated = {},
}: Props) {
  // F07 (ENTRY 134, owner approved 15 Nov 2026): the date-dependent parts are worked out in the browser (useToday, as
  // f5fde0cb did for other pages), so the page is not rebuilt each night for the date: ministers' meetings dated after
  // today (source typos) are hidden, and an earnings role counts as current through its "Until" day.
  const today = useToday(renderedOn ?? londonDay());
  const ministerMeetings = ministerMeetingsAll.filter((m) => !m.meeting_date || String(m.meeting_date).slice(0, 10) <= today);
  // Biography visibility: the database switch (mp_biography.bio_visible) decides
  // whenever that column exists (the page selects the whole row, so it arrives as
  // true/false). The code list BIO_VISIBLE_MEMBER_IDS is only used if the column
  // is missing, i.e. before the 2026-10-12e migration has run; delete the list
  // once that migration is live everywhere.
  const bioVisible = !HIDE_POLITICAL_BIO || (
    bio && typeof bio.bio_visible === 'boolean' ? bio.bio_visible : BIO_VISIBLE_MEMBER_IDS.has(memberId)
  );

  // Background tab: the sourced timeline in phase and date order.
  const timeline = sortTimeline(bio?.background_timeline ?? []);

  const hasBackground = !!((bio?.background_timeline && bio.background_timeline.length > 0) || (bio?.career_history && bio.career_history.length > 0)
    || (bio?.education && bio.education.length > 0) || bio?.career_background);
  const careerEntries = careerTimeline(career?.parliament, career?.research);
  // Roles (CH1): each post once, in the stored order, with the dates of every spell; and the elections lost.
  const uniqueByName = (list: Array<{ name: string }> | undefined) => (list ?? []).filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i);
  const governmentPosts = newestFirst(uniqueByName(bio?.government_posts).map((p) => ({ name: p.name, spells: postDates(careerEntries, 'Government post', p.name) })));
  const oppositionPosts = newestFirst(uniqueByName(bio?.opposition_posts).map((p) => ({ name: p.name, spells: postDates(careerEntries, 'Opposition post', p.name) })));
  const contests = careerEntries.filter((e) => e.group === 'elections' && e.title.startsWith('Contested ') && e.start);
  const has: Record<SectionId, boolean> = {
    bio: bioVisible && paragraphs.length > 0,
    // Background (24 Oct 2026): shown for a sourced timeline or the older career/education fields.
    // Standards findings (3 Nov 2026) sit at the foot of Background, so the tab also shows for an MP with findings only.
    career: hasBackground || conductFindings.length > 0,
    contact: !!(contact && (contact.phone || contact.email || contact.website || contact.twitter || contact.address_line1 || contact.council)),
    voting: (votingAll ?? totalVotes ?? votes.length) > 0,
    bills: sponsoredBills.length > 0,
    house: contributions.length > 0 || pmqsLinks(memberId, pmqsQuestions).length > 0,
    petitions: petitionsAvailable || !!constituencyPetitions,
    edms: !!edms && (edms.startedCount > 0 || edms.signedCount > 0),
    interests: interests.length > 0 || formerInterests.length > 0 || !!earlierRegisters,
    roles: !!(
      (spadAdvisers?.rows.length ?? 0) > 0 ||
      committeeMemberships.length > 0 ||
      governmentPosts.length > 0 ||
      oppositionPosts.length > 0 ||
      contests.length > 0 ||
      (bio?.committee_memberships && bio.committee_memberships.length > 0) ||
      (bio?.representations && bio.representations.length > 0) ||
      (bio?.party_history && bio.party_history.length > 0)
    ),
    earnings: true, // Always shown — every MP has the base salary at minimum.
    donations: true,
    diary: ministerMeetings.length > 0 || ministerHospitality.length > 0,
    expenses: expenses.length > 0,
  };
  const sections = ALL_SECTIONS.filter((s) => has[s.id]);
  const validIds = new Set<SectionId>(sections.map((s) => s.id));

  // Honour ?section= on initial mount so paginating the voting record
  // (which forces a full reload via the href-based <Pagination>) lands
  // the user back on the voting tab rather than the default first tab.
  // Otherwise a profile opens on 'bio' (Political bio) whenever the MP has a visible biography (owner, Cowork ENTRY 473,
  // 21 Nov 2026; it opened on Background from 20 Oct 2026), then on 'career' (Background) when that is shown, and on the
  // first section shown when neither is. A tab named in the address (?section= or #section-<id>) still wins.
  const initialActive: SectionId =
    initialSection && validIds.has(initialSection as SectionId)
      ? (initialSection as SectionId)
      : has.bio
        ? 'bio'
        : has.career
          ? 'career'
          : (sections[0]?.id ?? 'bio');
  const [active, setActive] = useState<SectionId>(initialActive);
  // ?section= in the address wins. The page is statically cached, so the server never sees the address
  // (initialSection is null there); read it here once the page has loaded.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('section');
    if (fromUrl && validIds.has(fromUrl as SectionId)) setActive(fromUrl as SectionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [expandedYear, setExpandedYear] = useState<number | null>(null);

  // Voting-record paging/search is client-driven so the profile page itself
  // can render statically (ISR). Seeded from the server-rendered page 1
  // (props `votes`/`totalVotes`); page 2+ and searches fetch from
  // /api/mps/[id]/votes without a full navigation.
  const [voteList, setVoteList] = useState<Vote[]>(votes);
  const [voteTotal, setVoteTotal] = useState<number>(totalVotes ?? votes.length);
  const [vPage, setVPage] = useState<number>(votePage);

  type DonationsPayload = {
    donations: Donation[];
    donorOtherRecipients: DonorOtherRecipients[];
    sectorCrossRef: SectorCrossRefEntry[];
    constituencyDonations: Donation[];
    /** ENTRY 1425: donations to this MP that were not kept (returned, forfeited, or impermissible and not accepted); not in donations. */
    notKeptDonations?: Donation[];
    /** One line on who the donor is, by donor page slug, where a donor background exists (owner, 1 Nov 2026). */
    donorProfiles?: Record<string, string>;
  };
  const [donationsPayload, setDonationsPayload] = useState<DonationsPayload | null>(null);
  const [donationsLoading, setDonationsLoading] = useState(false);
  const [vQuery, setVQuery] = useState<string>(voteQuery);
  const [vSearchInput, setVSearchInput] = useState<string>(voteQuery);
  const [vLoading, setVLoading] = useState(false);
  // After a new page of votes or a search is in, the reader is taken to the results (T1-MOB2 (2): lib/show-new-results.ts).
  // Prev and Next go to the "showing 21 to 40" heading inside the Older votes fold, above the paged list (Cowork, 12 Nov
  // 2026); a search goes to the count above the list.
  const voteResultsRef = useRef<HTMLParagraphElement>(null);
  const votePageRef = useRef<HTMLParagraphElement>(null);
  const voteMoved = useRef<'page' | 'search' | null>(null);
  useEffect(() => {
    const m = voteMoved.current; if (!m) return;
    voteMoved.current = null;
    showNewResults(m === 'page' && votePageRef.current ? votePageRef.current : voteResultsRef.current);
  }, [voteList, vPage, vQuery]);
  const loadVotes = async (page: number, query: string, quiet = false) => {
    setVLoading(true);
    try {
      const res = await fetch(`/api/mps/${memberId}/votes?page=${page}&q=${encodeURIComponent(query)}`);
      const d = await res.json();
      setVoteList(d.votes || []);
      setVoteTotal(d.total ?? 0);
      setVPage(page);
      setVQuery(query);
      // The search and page live in the address (T1-MOB2 (3)), so Back from a division restores them and the open
      // Voting record section; replaceState, so paging adds no history entries.
      const u = new URL(window.location.href);
      if (query) u.searchParams.set('vq', query); else u.searchParams.delete('vq');
      if (page > 1) u.searchParams.set('vp', String(page)); else u.searchParams.delete('vp');
      u.searchParams.set('section', 'voting');
      window.history.replaceState(window.history.state, '', u.toString());
      if (!quiet) voteMoved.current = query === vQuery ? 'page' : 'search';
    } catch {
      /* leave the current list in place on a failed fetch */
    } finally {
      setVLoading(false);
    }
  };
  // A search or page in the address (?vq=, ?vp=; T1-MOB2 (3)), as after Back from a division: load it once on arrival.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = (sp.get('vq') ?? '').slice(0, 100);
    const p = Math.max(1, parseInt(sp.get('vp') ?? '1', 10) || 1);
    if (!q && p === 1) return;
    const t = setTimeout(() => { void loadVotes(p, q, true).then(() => setVSearchInput(q)); }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // JS-driven float (opt-in). CSS sticky can't work under a transformed ancestor, so when
  // jsSticky is on we translate the sidebar down to keep it pinned ~24px from the top,
  // clamped to its container. All measurements use getBoundingClientRect (viewport/visual
  // px); the offset is divided by stickyScale to convert back to the element's local px.
  const stickyRef = useRef<HTMLDivElement>(null);
  const [stickyOffset, setStickyOffset] = useState(0);
  useEffect(() => {
    if (!jsSticky) return;
    const el = stickyRef.current;
    if (!el) return;
    const TOP_GAP = 24;
    const compute = () => {
      const parent = el.parentElement;
      if (!parent) return;
      const pr = parent.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const maxVisual = Math.max(0, pr.height - er.height - 8);
      const visualDelta = Math.max(0, Math.min(TOP_GAP - pr.top, maxVisual));
      setStickyOffset(visualDelta / stickyScale);
    };
    compute();
    window.addEventListener('scroll', compute, { passive: true });
    window.addEventListener('resize', compute);
    return () => {
      window.removeEventListener('scroll', compute);
      window.removeEventListener('resize', compute);
    };
    // `active` is a dep so the offset is recomputed after a tab change resizes
    // the section: switching to a short tab (Contact/Expenses) shrinks the
    // grid, and without this the translateY stays stale until the next scroll.
  }, [jsSticky, stickyScale, active]);

  // The open tab, for the address handlers below, which are set up once.
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);

  useEffect(() => {
    const apply = () => {
      // #<id>, or #section-<id> as the sidebar links write it (TB1).
      const raw = window.location.hash.slice(1);
      const h = (raw.startsWith('section-') && validIds.has(raw.slice(8) as SectionId) ? raw.slice(8) : raw) as SectionId;
      if (h && validIds.has(h)) { setActive(h); return; }
      // Anything else inside a tab (a pager screen, #register-history, #mp-delivery-numbers; TB2): open that tab and, once
      // it shows, bring the target into view. A target in the open tab (Previous and Next in a pager) changes nothing.
      const el = raw ? document.getElementById(raw) : null;
      const tab = tabOfElement(el, validIds)
        // Parts merged in MP1 keep their addresses (/register-history links to #register-history) even if absent.
        ?? (h === ('register-history' as SectionId) && validIds.has('interests') ? 'interests'
          : h === ('votes-2004-2016' as SectionId) && validIds.has('voting') ? 'voting' : null);
      if (!tab || tab === activeRef.current) return;
      setActive(tab);
      if (el) requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView()));
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [validIds]);

  // Expense claims and donations are not in the page HTML (owner's approval, 21 Oct 2026: they would add up to about
  // 300 KB to every MP page). They used to load when their tab was first opened, so the tab showed "Loading" for up to
  // a few seconds. Now both are fetched as soon as the page is idle after its first paint (25 Oct 2026, report 43), from
  // cached API answers, so opening either tab is instant; opening a tab before then starts its fetch at once. Visitors
  // who ask their browser to save data keep the old behaviour (fetched on opening the tab).
  const [expenseClaims, setExpenseClaims] = useState<ExpenseClaim[] | null>(expensesDetail ?? null);
  const [expenseClaimsFailed, setExpenseClaimsFailed] = useState(false);
  const expensesRequested = useRef(expensesDetail != null);
  const donationsRequested = useRef(false);
  // The Petitions tab's list, read when the tab is opened (null while loading; failed shows a short message).
  const [petitionsAnswer, setPetitionsAnswer] = useState<MpPetitionsAnswer | null>(null);
  const [petitionsFailed, setPetitionsFailed] = useState(false);
  const petitionsRequested = useRef(false);
  const loadPetitions = useCallback(() => {
    if (petitionsRequested.current) return;
    petitionsRequested.current = true;
    fetch(`/api/mps/${memberId}/petitions`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: MpPetitionsAnswer) => setPetitionsAnswer(data))
      .catch(() => setPetitionsFailed(true));
  }, [memberId]);
  const loadExpenses = useCallback(() => {
    if (expensesRequested.current) return;
    expensesRequested.current = true;
    fetch(`/api/mps/${memberId}/expenses`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: { claims: ExpenseClaim[] }) => setExpenseClaims(data.claims || []))
      .catch(() => setExpenseClaimsFailed(true));
  }, [memberId]);
  const loadDonations = useCallback(() => {
    if (donationsRequested.current) return;
    donationsRequested.current = true;
    setDonationsLoading(true);
    fetch(`/api/mps/${memberId}/donations`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data: DonationsPayload) => setDonationsPayload(data))
      .catch(() => setDonationsPayload({ donations: [], donorOtherRecipients: [], sectorCrossRef: [], constituencyDonations: [] }))
      .finally(() => setDonationsLoading(false));
  }, [memberId]);
  useEffect(() => {
    if (window.matchMedia(phoneUpTo(PHONE_MAX)).matches) return; // phones: each loads when its section comes into view (below)
    if (active === 'expenses') loadExpenses();
    if (active === 'donations') loadDonations();
    if (active === 'petitions') loadPetitions();
  }, [active, loadExpenses, loadDonations, loadPetitions]);
  // A section hidden by the stylesheet (every tab but the open one from 640px, every closed fold below it) never comes
  // into view, so this loads only what is on screen at any width. data-section-block is on PhoneFolds' section body.
  useEffect(() => {
    const load: Partial<Record<SectionId, () => void>> = { expenses: loadExpenses, donations: loadDonations, petitions: loadPetitions };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) load[(e.target as HTMLElement).dataset.sectionBlock as SectionId]?.();
    }, { rootMargin: '400px 0px' });
    document.querySelectorAll<HTMLElement>('[data-section-block]').forEach((el) => { if (load[el.dataset.sectionBlock as SectionId]) io.observe(el); });
    return () => io.disconnect();
  }, [loadExpenses, loadDonations, loadPetitions]);
  useEffect(() => {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    // Phones (owner, 4 Nov 2026): sections are closed, so each loads when it is opened (the observer above).
    if (saveData || window.matchMedia(phoneUpTo(PHONE_MAX)).matches) return;
    const start = () => { loadDonations(); loadExpenses(); };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(start, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(start, 1500);
    return () => clearTimeout(t);
  }, [loadExpenses, loadDonations]);

  // Phones and tablets (below the lg breakpoint, 1024px): the section buttons
  // become one sideways-swiping row instead of a 13-button column, so the
  // biography starts near the top of the page. A soft fade on the right shows
  // there are more tabs; it goes once the row is scrolled to the end. The open
  // tab's button is kept in view (moves the row only, never the page).
  const sectionNavRef = useRef<HTMLElement | null>(null);
  const [navMoreRight, setNavMoreRight] = useState(false);
  useEffect(() => {
    const nav = sectionNavRef.current;
    if (!nav) return;
    const check = () => setNavMoreRight(nav.scrollWidth > nav.clientWidth && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
    check();
    nav.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // The Follow chip at the end of the row changes its text once the reader's state is known, which changes the
    // row's width: check again then too.
    const mo = new MutationObserver(check);
    mo.observe(nav, { childList: true, subtree: true, characterData: true });
    return () => {
      nav.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      mo.disconnect();
    };
  }, []);
  useEffect(() => {
    const nav = sectionNavRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    const btn = nav.querySelector<HTMLElement>(`[data-section="${active}"]`);
    if (!btn) return;
    const left = btn.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + btn.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = Math.max(0, left - 16);
    }
  }, [active]);

  // A tab change is a page view (owner's approval, 21 Oct 2026): the address becomes ?section=<id> through
  // history.pushState (no reload; Back returns to the previous tab) and Vercel Analytics is told, because its own
  // tracking only counts a change of path. #<id> links still open a tab (the hashchange effect above).
  const select = (id: SectionId) => {
    if (id === active) return;
    setActive(id);
    if (typeof window === 'undefined') return;
    window.history.pushState(null, '', `${window.location.pathname}?section=${id}`);
    pageview({ path: window.location.pathname });
  };
  useEffect(() => {
    const onPop = () => {
      // Previous and Next in a paged list (NoJsPager) change only the hash: stay on this tab (PC4).
      if (!new URLSearchParams(window.location.search).get('section') && document.getElementById(window.location.hash.slice(1))?.classList.contains('njp-a')) return;
      // The tab the address names: ?section=<id>, #<id>, #section-<id>, or the tab holding the #target (TB2).
      const raw = window.location.hash.slice(1);
      const fromHash = !raw ? null
        : validIds.has(raw as SectionId) ? (raw as SectionId)
        : raw.startsWith('section-') && validIds.has(raw.slice(8) as SectionId) ? (raw.slice(8) as SectionId)
        : tabOfElement(document.getElementById(raw), validIds);
      const fromUrl = new URLSearchParams(window.location.search).get('section') || fromHash;
      setActive(fromUrl && validIds.has(fromUrl as SectionId) ? (fromUrl as SectionId) : initialActive);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [validIds, initialActive]);

  // Index expense claims by year for the drilldown.
  const claimsByYear = useMemo(() => {
    const map = new Map<number, ExpenseClaim[]>();
    for (const c of expenseClaims ?? []) {
      if (!map.has(c.year)) map.set(c.year, []);
      map.get(c.year)!.push(c);
    }
    return map;
  }, [expenseClaims]);

  const currentCommittees = useMemo(
    () =>
      [...committeeMemberships.filter((m) => m.end_date === null)].sort((a, b) => {
        if (a.role === 'Chair' && b.role !== 'Chair') return -1;
        if (b.role === 'Chair' && a.role !== 'Chair') return 1;
        return (a.committee_name ?? '').localeCompare(b.committee_name ?? '');
      }),
    [committeeMemberships],
  );
  const formerCommittees = useMemo(
    () => committeeMemberships.filter((m) => m.end_date !== null),
    [committeeMemberships],
  );

  const allBreakdown: Array<{ key: keyof ExpenseSummary; label: string; short: string }> = [
    { key: 'office_spend',             label: 'Office',               short: 'Office' },
    { key: 'staffing_spend',           label: 'Staffing',             short: 'Staff' },
    { key: 'accommodation_spend',      label: 'Accommodation',        short: 'Accom.' },
    { key: 'travel_subsistence_spend', label: 'Travel + Subsistence', short: 'Travel' },
    { key: 'other_costs_spend',        label: 'Other costs',          short: 'Other' },
    { key: 'winding_up_spend',         label: 'Winding up',           short: 'Wind.' },
  ];
  // Compact mode (landing folder): abbreviate headers and drop any column that is zero
  // across every year, so the table fits without horizontal scrolling.
  const breakdownLabels = allBreakdown
    .filter((b) => !compactExpenses || expenses.some((e) => Number(e[b.key]) > 0))
    .map((b) => ({ key: b.key, label: compactExpenses ? b.short : b.label }));

  // One section's content (the active tab on desktop; each section in turn on phones).
  // The biography's "Last reviewed" line and Sources fold: after the text, and on phones after its last page (BioPager).
  const bioAfter = (
    <>
      {bio?.bio_last_reviewed && (
        <div className="mp-bio-provenance" style={{ marginTop: '8px', paddingTop: '12px', borderTop: '1px solid rgba(20,16,13,0.18)', fontSize: '15px' }}>
          {bio?.bio_last_reviewed && (
            <p style={{ margin: '0 0 8px' }}>
              Last reviewed: {new Date(`${bio.bio_last_reviewed}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })}
            </p>
          )}
        </div>
      )}
      {/* The biography's sources (owner approved 16 Nov 2026, COWORK-TO-T1 ENTRY 180, T1-BIOSOURCES; reversing T1-MPCLEAN for
          the biography only): one closed "Sources (N)" fold listing mp_biography.bio_sources, each title linked, with
          what it supports on its own line. The site's Sources fold (PageSources, A9); the inline links beside each claim
          stay as they are. Only https addresses, as BioText's links. Nothing when there are none. */}
      {(bio?.bio_sources?.length ?? 0) > 0 && (
        <div className="mp-bio-sources">
          <PageSources
            marginTop="12px"
            sources={(bio?.bio_sources ?? []).map((s) =>
              s.url && /^https:\/\//.test(s.url)
                ? { label: s.title, href: s.url, note: s.supports ? <span style={{ display: 'block' }}>{s.supports}</span> : undefined }
                : null)}
          />
        </div>
      )}
    </>
  );
  const renderSection = (active: SectionId) => (
    <>
        {active === 'career' && (
          <>
            <h2 style={sectionH2}>Background</h2>
            {timeline.length > 0 ? (
              <>
                <p style={{ fontSize: '15px', marginBottom: '16px' }}>From education to today.</p>
                {TIMELINE_PHASES.map(({ phase, heading }) => {
                  const rows = timeline.filter((e) => e.phase === phase);
                  if (rows.length === 0) return null;
                  return (
                    <div key={phase} style={{ marginBottom: '18px' }}>
                      {/* MP2d: each phase a fold of its own on phones, with its count. */}
                      <SubFold label={heading} summary={countOf(rows.length, 'entry', 'entries')}>
                      <div style={backgroundLabel}>{heading}</div>
                      <FirstThenAll wrap={(kids) => <>{kids}</>} items={rows.map((e, idx) => (
                        <TimelineEntry key={idx} entry={e} last={idx === rows.length - 1} />
                      ))} />
                      </SubFold>
                    </div>
                  );
                })}
                {bio?.background_last_checked && (
                  <p style={{ fontSize: '15px', marginBottom: '26px' }}>Last checked: {dayMonthYear(bio.background_last_checked)}</p>
                )}
              </>
            ) : hasBackground && (
            <>
            <p style={{ fontSize: '15px', marginBottom: '24px' }}>Qualifications and career before entering Parliament, so you can weigh an MP&rsquo;s relevant background.</p>

            {bio?.education && bio.education.length > 0 && (
              <div style={{ marginBottom: '26px' }}>
                <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: '#7a1612', fontWeight: 'bold', marginBottom: '8px' }}>Education</div>
                <div style={{ fontSize: '15px', lineHeight: 1.5 }}>{bio.education.join(' · ')}</div>
              </div>
            )}

            {(bio?.career_history ?? []).length > 0 && (
              <div style={{ marginBottom: '8px' }}>
                <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: '#7a1612', fontWeight: 'bold', marginBottom: '12px' }}>Roles</div>
                <FirstThenAll wrap={(kids) => <>{kids}</>} items={(bio?.career_history ?? []).map((job, idx) => {
                  const last = idx === (bio?.career_history?.length ?? 0) - 1;
                  return (
                    <div key={idx} style={{ marginBottom: '18px', paddingBottom: '14px', borderBottom: last ? 'none' : '1px solid rgba(20,16,13,0.15)' }}>
                      <div style={{ fontSize: '17px', fontWeight: 'bold', lineHeight: 1.3 }}>{job.role}</div>
                      {job.organisation && <div style={{ fontSize: '15px', marginTop: '2px' }}>{job.organisation}</div>}
                      {job.period && <div style={{ fontSize: '15px', fontStyle: 'italic', marginTop: '2px' }}>{job.period}</div>}
                      {job.detail && <div style={{ fontSize: '15px', lineHeight: 1.6, marginTop: '6px' }}>{job.detail}</div>}
                    </div>
                  );
                })} />
              </div>
            )}

            {bio?.career_background && (
              <div style={{ marginTop: '26px', paddingTop: '20px', borderTop: '1px solid rgba(20,16,13,0.15)' }}>
                <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.12em', color: '#7a1612', fontWeight: 'bold', marginBottom: '8px' }}>Background</div>
                <p style={{ fontSize: '15px', lineHeight: 1.75 }}>{bio.career_background}</p>
              </div>
            )}
            </>
            )}
            <StandardsFindings findings={conductFindings} headingStyle={sectionH3} />
          </>
        )}
        {active === 'bio' && bioVisible && (
          <>
            <h2 style={sectionH2}>Political Biography</h2>

            {/* Activity stat-tile strip removed 2026-06-06 per user request.
                The mp_activity_metrics data is still fetched and passed in
                as the `activity` prop; the ActivityTile component is still
                defined below. Reinstate by restoring the <section> block
                here if the metrics view is wanted back. */}

            {/* The text, in pages on phones when it runs past 200 words (Cowork ENTRY 445 B, BioPager.tsx); from 768px up, and
                without JavaScript, the whole biography as before. The "Last reviewed" line and the Sources fold follow the last
                page only on phones. Labels in bold, label only paragraphs as subheadings, and https source links beside each
                claim (BF1, BioText.tsx). */}
            {paragraphs.length === 0 ? (
              <>
                <div data-article-body="" style={{ lineHeight: '1.8', fontSize: '16px', letterSpacing: '0.01em' }}>
                  <p>Biography unavailable.</p>
                </div>
                {bioAfter}
              </>
            ) : (
              <BioPager
                paragraphs={paragraphs}
                paragraphStyle={(idx) => {
                  const tilt = idx % 4;
                  const rot = tilt === 0 ? '0.1deg' : tilt === 1 ? '-0.15deg' : tilt === 2 ? '0.08deg' : '-0.1deg';
                  return { marginBottom: '16px', transform: `rotate(${rot})` };
                }}
                after={bioAfter}
              />
            )}

          </>
        )}

        {active === 'contact' && contact && (
          <>
            <h2 style={sectionH2}>Contact</h2>
            <ul style={{ listStyle: 'none', padding: 0, fontSize: '16px', lineHeight: '1.8' }}>
              {contact.phone && <li><strong>Phone:</strong> <span style={{ fontFamily: 'monospace' }}>{contact.phone}</span></li>}
              {contact.email && <li><strong>Email:</strong> <a href={`mailto:${contact.email}`} style={inkLink}>{contact.email}</a></li>}
              {contact.website && <li><strong>Website:</strong> {contact.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</li>}
              {contact.twitter && <li><strong>X / Twitter:</strong> {contact.twitter.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '@').replace(/\/$/, '')}</li>}
              {(contact.address_line1 || contact.postcode) && (
                <li style={{ marginTop: '12px' }}>
                  <strong>Constituency office:</strong>
                  <div style={{ marginLeft: '12px', fontFamily: 'monospace', whiteSpace: 'pre-line' }}>
                    {contact.address_line1 || ''}
                    {contact.address_line1 && contact.postcode ? '\n' : ''}
                    {contact.postcode || ''}
                  </div>
                </li>
              )}
              {contact.council && <li><strong>Local council:</strong> <Link href={contact.council.href} className="og-tap" style={inkLink}>{contact.council.label}</Link></li>}
            </ul>
            {/* Free school meals in the constituency (owner approved 18 Nov 2026, Cowork ENTRY 303): the January school census. */}
            {constituencyFsm && (
              <div style={{ marginTop: '18px', fontSize: '15px', lineHeight: 1.6 }}>
                <h3 style={{ ...sectionH3, marginTop: 0 }}>Free school meals in {constituencyFsm.constituency ?? 'this constituency'}</h3>
                <p style={{ margin: '0 0 6px' }}>
                  Pupils eligible, {constituencyFsm.when}: <strong>{constituencyFsm.eligible}</strong>, <strong>{constituencyFsm.share}</strong> of {constituencyFsm.pupils} pupils{constituencyFsm.england ? ` (England ${constituencyFsm.england})` : ''}
                  {constituencyFsm.prev ? `; ${constituencyFsm.prev.share} in ${constituencyFsm.prev.when}` : ''}.
                </p>
                {constituencyFsm.took != null && <p style={{ margin: '0 0 6px' }}>{constituencyFsm.took.toFixed(1)} per cent of eligible pupils took a free meal on census day.</p>}
                <p style={{ margin: 0 }}>Source: Department for Education, Schools, pupils and their characteristics. <Link href="/councils/free-school-meals" prefetch={false} style={inkLink}>Every council area</Link>.</p>
              </div>
            )}
          </>
        )}

        {active === 'voting' && (
          <>
            <h2 style={sectionH2}>Voting Record</h2>
            <SectionUpdated date={lastUpdated.voting} />

            {/* Votes against most of their own party. Individual votes are marked REBEL in
                the list. Counted from the party the MP belonged to on the day of each vote. */}
            {(() => {
              const { sinceElection, votesSinceElection, allVotes } = rebellions;
              const plural = (n: number) => `${n.toLocaleString('en-GB')} time${n === 1 ? '' : 's'}`;
              const red = { color: '#7a1612', fontWeight: 'bold' as const };
              return (
              <div style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', marginBottom: '14px', lineHeight: 1.5 }}>
                <p style={{ margin: '0 0 4px' }}>
                  {votesSinceElection > 0 ? (
                    sinceElection > 0 ? (
                      <>
                        <span style={red}>Voted against most of their party {plural(sinceElection)} since the July 2024 election</span>
                        <span> · {((sinceElection / votesSinceElection) * 100).toFixed(1)} per cent of their {votesSinceElection.toLocaleString('en-GB')} votes in that time. These votes are marked </span>
                        <span style={red}>REBEL</span><span> below.</span>
                      </>
                    ) : (
                      <span>Has not voted against most of their party since the July 2024 election.</span>
                    )
                  ) : allVotes > 0 ? (
                    <>
                      <span style={red}>Voted against most of their party {plural(allVotes)} in the votes we hold (from 2016)</span>
                      <span>. These votes are marked </span><span style={red}>REBEL</span><span> below.</span>
                    </>
                  ) : (
                    <span>No votes against most of their party in the votes we hold.</span>
                  )}
                </p>
                <p style={{ margin: 0 }}>
                  Counted using their party on the day of each vote. Free votes, where MPs are not told how to vote, are included.
                  {partyWhipSlug && (
                    <>
                      {' '}
                      <Link href={`/parties/${partyWhipSlug}/whip`} style={{ color: '#7a1612', fontWeight: 'bold', textDecoration: 'underline', textUnderlineOffset: '2px' }}>
                        How their party votes →
                      </Link>
                    </>
                  )}
                </p>
              </div>
              );
            })()}

            {/* Per-section search. Native HTML <form> with GET so it works
                without JS and the URL captures the query for sharing.
                Submitting always lands on page 1 of the matches. */}
            <form
              onSubmit={(e) => { e.preventDefault(); loadVotes(1, vSearchInput.trim()); }}
              style={{
                display: 'flex',
                gap: '6px',
                flexWrap: 'wrap',
                alignItems: 'center',
                marginBottom: '16px',
                fontFamily: 'var(--font-special-elite), monospace',
                fontSize: '15px',
              }}
            >
              <input className="og-sbox-input"
                type="search"
                value={vSearchInput}
                onChange={(e) => setVSearchInput(e.target.value)}
                placeholder="Search this MP's votes…"
                aria-label="Search voting record"
                style={{
                  flex: '1 1 220px',
                  minWidth: 0,
                  padding: '6px 10px',
                  fontFamily: 'var(--font-special-elite), monospace',
                  fontSize: '15px',
                  color: '#14100d',
                  border: '1px solid rgba(20,16,13,0.3)',
                  background: 'transparent',
                }}
              />
              <button className="og-sbox-btn"
                type="submit"
                disabled={vLoading}
                style={{
                  padding: '6px 14px',
                  fontFamily: 'var(--font-special-elite), monospace',
                  fontSize: '15px',
                  letterSpacing: '0.04em',
                  color: '#14100d',
                  border: '1px solid rgba(20,16,13,0.3)',
                  background: 'transparent',
                  cursor: vLoading ? 'default' : 'pointer',
                }}
              >
                Search
              </button>
              {vQuery && (
                <button
                  type="button"
                  onClick={() => { setVSearchInput(''); loadVotes(1, ''); }}
                  style={{ ...inkLink, fontSize: '15px', marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
                >
                  Clear
                </button>
              )}
            </form>

            <p ref={voteResultsRef} id="mp-vote-results" style={{ marginBottom: '16px', scrollMarginTop: '16px' }}>
              {vQuery ? (
                <>
                  <strong>{voteTotal.toLocaleString()}</strong>{' '}
                  match{voteTotal === 1 ? '' : 'es'} for &ldquo;{vQuery}&rdquo;
                </>
              ) : (
                <>
                  <strong>{voteTotal.toLocaleString()}</strong> divisions recorded
                </>
              )}
              {voteTotal > votesPerPage && (
                <>
                  {' '}
                  · showing {votesPerPage * (vPage - 1) + 1}-
                  {Math.min(votesPerPage * vPage, voteTotal)}
                </>
              )}
              .
            </p>
            {/* MP2b (9 Nov 2026): the 10 most recent votes in view; on phones the rest of the page of votes, the paging and every vote by
                year sit in a closed fold of their own (SubFold: a native <details> under 640px, unchanged from 640px up), so the
                opened Voting record folder stays short. */}
            {(() => {
              const voteUl: React.CSSProperties = { listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: '1.7', opacity: vLoading ? 0.5 : 1, transition: 'opacity 0.15s' };
              const voteItem = (v: (typeof voteList)[number]) => (
                  <li key={v.id} style={{ padding: '8px 0', borderBottom: inkDivider }}>
                    {/* MP2b-2: on phones the division title is clamped to 2 lines (CSS only, so the full title is still the link's
                        text and accessible name, with JavaScript on or off); the vote, date and result line below is not. */}
                    <div className="mp-vote-title">
                      {v.bill_id ? (
                        <Link href={`/bills/${v.bill_id}`} style={inkLink}>
                          {v.division_title}
                        </Link>
                      ) : v.is_si && v.division_id ? (
                        <Link href={`/statutory-instruments/${v.division_id}`} style={inkLink}>
                          {v.division_title}
                        </Link>
                      ) : v.division_date_only && v.division_number != null ? (
                        // Our own division detail page renders the full per-MP
                        // breakdown grouped by party — built on the parlparse
                        // import data we already hold. Slug matches the
                        // parlparse id format so external sites linking to us
                        // can use the same URL shape.
                        <Link
                          href={`/divisions/pw-${v.division_date_only}-${v.division_number}-commons`}
                          style={inkLink}
                        >
                          {v.division_title}
                        </Link>
                      ) : (
                        v.division_title
                      )}
                    </div>
                    <div style={{ fontSize: '15px' }}>
                      {fmtDate(v.division_date)} · <strong>{v.vote_type.toUpperCase()}</strong>
                      {v.is_rebellion && <span style={{ color: '#7a1612' }}> · REBEL</span>}
                    </div>
                  </li>
              );
              // From page 2 the whole page of votes is in the Older votes fold, under its "Showing 21 to 40" heading (so the
              // heading names exactly the list beneath it); page 1 keeps its most recent votes in view (T1-MOB2).
              const recent = vPage === 1 ? voteList.slice(0, RECENT_VOTES) : [];
              const older = vPage === 1 ? voteList.slice(RECENT_VOTES) : voteList;
              return (
                <>
                  {recent.length > 0 && <ul style={voteUl}>{recent.map(voteItem)}</ul>}
                  {/* Empty-state when a search returns nothing. */}
                  {vQuery && voteList.length === 0 && !vLoading && (
                    <p style={{ marginTop: '20px', fontStyle: 'italic' }}>
                      No divisions matched &ldquo;{vQuery}&rdquo;.{' '}
                      <button type="button" onClick={() => { setVSearchInput(''); loadVotes(1, ''); }} style={{ ...inkLink, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>
                        Show all
                      </button>
                      .
                    </p>
                  )}
                  {(older.length > 0 || voteTotal > votesPerPage || !!votingArchive) && (
                    <>
                    {/* Phones (owner standing rule, Cowork ENTRY 539 and 542 item 7, 23 Nov 2026): the older votes and the votes
                        by year from Hansard each in their own fold, so neither opening adds more than about 1,500px. From the
                        phone width up both show as before. */}
                    {(older.length > 0 || voteTotal > votesPerPage) && <SubFold label="Older votes" summary={voteTotal > RECENT_VOTES ? `${(voteTotal - Math.min(RECENT_VOTES, voteList.length)).toLocaleString('en-GB')} more` : null}>
                      {voteTotal > votesPerPage && (
                        <p ref={votePageRef} id="mp-vote-page" style={{ fontWeight: 'bold', margin: '4px 0 8px', scrollMarginTop: '16px' }}>
                          Showing {(votesPerPage * (vPage - 1) + (vPage === 1 ? Math.min(RECENT_VOTES, voteList.length) : 0) + 1).toLocaleString('en-GB')} to {Math.min(votesPerPage * vPage, voteTotal).toLocaleString('en-GB')} of {voteTotal.toLocaleString('en-GB')}{vQuery ? ` matching \u201c${vQuery}\u201d` : ''}
                        </p>
                      )}
                      {older.length > 0 && <ul style={voteUl}>{older.map(voteItem)}</ul>}
                      {voteTotal > votesPerPage && (() => {
                        const totalPages = Math.ceil(voteTotal / votesPerPage);
                        const prevOff = vLoading || vPage <= 1;
                        const nextOff = vLoading || vPage >= totalPages;
                        const base = { fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', padding: '6px 14px', color: '#14100d', border: '1px solid rgba(20,16,13,0.3)', background: 'transparent' } as const;
                        return (
                          <div style={{ marginTop: '24px', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                            <button type="button" disabled={prevOff} onClick={() => loadVotes(vPage - 1, vQuery)} style={{ ...base, cursor: prevOff ? 'default' : 'pointer', textDecoration: prevOff ? 'line-through' : 'none', borderStyle: prevOff ? 'dashed' : 'solid' }}>← Prev</button>
                            <span style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px' }}>Page {vPage} of {totalPages}</span>
                            <button type="button" disabled={nextOff} onClick={() => loadVotes(vPage + 1, vQuery)} style={{ ...base, cursor: nextOff ? 'default' : 'pointer', textDecoration: nextOff ? 'line-through' : 'none', borderStyle: nextOff ? 'dashed' : 'solid' }}>Next →</button>
                          </div>
                        );
                      })()}
                    </SubFold>}
                    {/* MP1 (owner, 7 Nov 2026): the votes from Hansard, October 2004 to March 2016, with one total and one list by year. */}
                    {votingArchive && <SubFold label="Every vote by year">{votingArchive}</SubFold>}
                    </>
                  )}
                </>
              );
            })()}
          </>
        )}

        {active === 'bills' && (
          <>
            <h2 style={sectionH2}>Bills Sponsored</h2>
            <SectionUpdated date={lastUpdated.bills} />
            <NoJsPager id="bills-sponsored" always count={sponsoredBills.length} rows="> li" rowPx={sponsoredBills.map((b) => phoneRowPx(b.title, b.current_stage, billSummary(b)))} room={1200}>
            <ul style={{ listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: '1.7' }}>
              {sponsoredBills.map((b) => (
                <li key={b.id} style={{ padding: '12px 0', borderBottom: inkDivider }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <Link href={`/bills/${b.id}`} style={{ ...inkLink, fontWeight: 'bold' }}>{b.title}</Link>
                    {isLaw(b) && <span style={{ background: '#7a1612', color: '#f4e8d4', padding: '1px 6px', fontSize: '15px', letterSpacing: '0.08em' }}>✓ ACT</span>}
                    {b.status && <span style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{b.status}</span>}
                  </div>
                  {b.current_stage && (
                    <div style={{ fontSize: '15px' }}>Stage: {b.current_stage}{b.last_update ? ` · updated ${fmtDate(b.last_update)}` : ''}</div>
                  )}
                  {billSummary(b) && (
                    <p style={{ marginTop: '6px', fontSize: '15px', lineHeight: '1.55' }}>{billSummary(b)}</p>
                  )}
                </li>
              ))}
            </ul>
            </NoJsPager>
          </>
        )}

        {active === 'house' && (
          <>
            <h2 style={sectionH2}>In the House</h2>
            <SectionUpdated date={lastUpdated.house} />
            <p style={{ fontSize: '15px', marginBottom: '18px' }}>
              The most recent debates this Member has taken part in, from the official Hansard record: speeches, questions, interventions and ministerial answers.
            </p>
            {activity && (activity.speeches_year != null || activity.questions_year != null) && (
              <p style={{ fontSize: '15px', marginBottom: '20px' }}>
                {activity.speeches_year != null && <span><strong>{activity.speeches_year}</strong> speeches</span>}
                {activity.speeches_year != null && activity.questions_year != null && ' · '}
                {activity.questions_year != null && <span><strong>{activity.questions_year}</strong> questions</span>}
                <span > in the last year</span>
              </p>
            )}
            <NoJsPager id="house-debates" always count={contributions.length} rows="> li" size={10}>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {contributions.map((c, i) => {
                const chips: string[] = [];
                if (c.speech_count) chips.push(`${c.speech_count} ${c.speech_count === 1 ? 'speech' : 'speeches'}`);
                if (c.question_count) chips.push(`${c.question_count} ${c.question_count === 1 ? 'question' : 'questions'}`);
                if (c.intervention_count) chips.push(`${c.intervention_count} ${c.intervention_count === 1 ? 'intervention' : 'interventions'}`);
                if (c.answer_count) chips.push(`${c.answer_count} ${c.answer_count === 1 ? 'answer' : 'answers'}`);
                if (c.statement_count) chips.push(c.statement_count === 1 ? 'statement' : 'statements');
                const url = debateUrl(c);
                return (
                  <li key={i} style={{ padding: '11px 0', borderBottom: inkDivider }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', whiteSpace: 'nowrap' }}>{fmtDate(c.sitting_date)}</span>
                      {url ? (
                        <Link href={url} style={{ ...inkLink, fontWeight: 'bold', fontSize: '15px' }}>{(c.debate_title || 'Debate').trim()}</Link>
                      ) : (
                        <span style={{ fontWeight: 'bold', fontSize: '15px' }}>{(c.debate_title || 'Debate').trim()}</span>
                      )}
                      {c.section && <span style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{c.section}</span>}
                    </div>
                    {chips.length > 0 && (
                      <div style={{ fontSize: '15px', marginTop: '3px' }}>{chips.join(' · ')}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            </NoJsPager>
            {pmqsQuestions.prime_minister + pmqsQuestions.standing_in === 0 && pmqsQuestions.asked > 0 && (
              <p style={{ fontSize: '15px', margin: '16px 0 0', color: '#14100d' }}>
                <strong>Questions at PMQs: {pmqsQuestions.asked.toLocaleString('en-GB')}</strong>{' '}
                <Link href={`/mps/${memberId}/pmqs`} style={{ ...inkLink, fontWeight: 'bold' }}>See {pmqsQuestions.asked === 1 ? 'the question' : 'them all'}</Link>
              </p>
            )}
            {pmqsQuestions.prime_minister + pmqsQuestions.standing_in > 0 && pmqsLinks(memberId, pmqsQuestions).map((l) => (
              <p key={l.href} style={{ fontSize: '15px', margin: '16px 0 0', color: '#14100d' }}>
                <Link href={l.href} style={{ ...inkLink, fontWeight: 'bold' }}>{l.label}</Link>
              </p>
            ))}
            {/* Written questions (ENTRY 159, owner 16 Nov 2026): no longer on this page; the sidebar's "Written questions"
                item links to /mps/[id]/questions, which lists them all. */}
          </>
        )}

        {/* Petitions (owner, 30 Oct 2026, cache Stage 2a part 4): the heading and the note with its link to the petitions
            site are always in the page, hidden unless the tab is open, so crawlers see them; the list, with its live
            signature counts, is loaded from /api/mps/[id]/petitions when the tab opens. */}
        {(petitionsAvailable || !!constituencyPetitions) && active === 'petitions' && (() => {
          const fmtNum = (n: number) => n.toLocaleString('en-GB');
          const ordinal = (n: number) => {
            const mod100 = n % 100;
            if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
            const suffix = ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
            return `${n}${suffix}`;
          };
          const rankText = (p: ConstituencyPetition) => {
            if (p.rankOutOf == null) return `${ordinal(p.rank)} highest constituency`;
            if (p.rankOutOf >= 650) return `${ordinal(p.rank)} highest of all ${fmtNum(p.rankOutOf)} constituencies`;
            return `${ordinal(p.rank)} highest of the ${fmtNum(p.rankOutOf)} constituencies with signatures`;
          };
          const chip: React.CSSProperties = { fontSize: '15px', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '1px 6px', border: '1px solid #14100d', color: '#14100d', whiteSpace: 'nowrap' };
          const note: React.CSSProperties = { fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', color: '#14100d', opacity: 1, margin: '18px 0 0' };
          const list = petitionsAnswer?.petitions ?? [];
          return (
            <section hidden={active !== 'petitions'} aria-labelledby="mp-petitions-heading">
              <h2 id="mp-petitions-heading" style={sectionH2}>Petitions</h2>
              <SectionUpdated date={lastUpdated.petitions} />
              <p style={{ fontSize: '15px', marginBottom: '12px', color: '#14100d' }}>
                The petitions most signed by people in this constituency.
              </p>
              {/* Threshold note: always visible above the list, full black per
                  house rule for small explanatory text. The threshold must stay
                  in sync with PETITION_SIGNATURE_THRESHOLD (lib/petitions.ts). */}
              <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', lineHeight: 1.6, color: '#14100d', opacity: 1, border: '1px dashed rgba(20,16,13,0.45)', padding: '10px 12px', marginBottom: '18px' }}>
                This shows petitions from the current Parliament on the{' '}
                UK Parliament petitions website{' '}
                that reached 10,000 signatures, the point at which the government must respond. Petitions with fewer signatures are not included{constituencyPetitions ? ', apart from any among the five most signed here' : ''}. Constituency counts come from the petitions site, are based on the postcode each signer gives, and are updated daily.
              </p>
              {/* MP1 (owner, 7 Nov 2026): "Petitions in this constituency", once a block below the sections, is the same data as this
                  list (petitions signed here, counted by the petitions site), so they are one list: each petition once, with its local
                  signatures and national total, most signed here first. Its five are in the page's HTML, so they show with JavaScript
                  off; the full list arrives from /api/mps/[id]/petitions. */}
              {(() => {
                type Row = { id: number; title: string; here: number; total: number; full: ConstituencyPetition | null };
                const rows = new Map<number, Row>();
                for (const p of constituencyPetitions?.top.petitions ?? []) rows.set(p.id, { id: p.id, title: p.title, here: p.here, total: p.total, full: null });
                for (const p of list) rows.set(p.petitionId, { id: p.petitionId, title: p.title, here: p.localSignatures, total: p.totalSignatures, full: p });
                const merged = [...rows.values()].sort((a, b) => b.here - a.here || a.title.localeCompare(b.title));
                const checkedOn = petitionsAnswer?.checkedOn ?? constituencyPetitions?.top.checkedOn ?? null;
                return (
                  <>
                    <h3 style={{ ...sectionH3, marginTop: 0 }}>Petitions signed in {constituencyPetitions?.constituency ?? 'this constituency'}</h3>
                    {petitionsFailed && <p role="status" style={note}>The full list of petitions could not be loaded just now. Please try again later.</p>}
                    {!petitionsFailed && !petitionsAnswer && merged.length === 0 && <p role="status" style={note}>Loading the petitions.</p>}
                    {petitionsAnswer && merged.length === 0 && <p style={note}>No petition from this constituency has reached 10,000 signatures yet.</p>}
                    {merged.length > 0 && (
                      <NoJsPager id="petitions-local" always count={merged.length} rows="> li" size={10}>
                      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                        {merged.map((r) => (
                          <li key={r.id} style={{ padding: '12px 0', borderBottom: inkDivider }}>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                              <a href={`/petitions/${r.id}`} style={{ ...inkLink, fontWeight: 'bold', fontSize: '15px' }}>{r.title}</a>
                              {r.full && <span style={chip}>{r.full.state === 'open' ? 'Open' : 'Closed'}</span>}
                              {r.full?.governmentResponseAt && <span style={chip}>Government responded {fmtDate(r.full.governmentResponseAt)}</span>}
                              {r.full?.debatedOn && <span style={chip}>Debated {fmtDate(r.full.debatedOn)}</span>}
                            </div>
                            <div style={{ fontSize: '15px', marginTop: '4px', color: '#14100d' }}>
                              <strong>{fmtNum(r.here)}</strong> {r.here === 1 ? 'signature' : 'signatures'} here{r.full ? ` · ${rankText(r.full)}` : ''} · {fmtNum(r.total)} signatures in total
                            </div>
                          </li>
                        ))}
                      </ul>
                      </NoJsPager>
                    )}
                    {checkedOn && <p style={note}>Counts as checked on {fmtDate(checkedOn)}. Counts for closed petitions are final; open petitions are checked daily. Source: UK Parliament Petitions (petition.parliament.uk).</p>}
                    {constituencyPetitions && (
                      <p style={{ fontSize: '15px', margin: '4px 0 0' }}><Link href={`/petitions?constituency=${constituencyPetitions.gss}`} prefetch={false} style={{ display: 'inline-block', padding: '10px 0', color: '#14100d', textDecoration: 'underline' }}>More petitions in this constituency</Link></p>
                    )}
                  </>
                );
              })()}
            </section>
          );
        })()}

        {active === 'edms' && edms && (() => {
          const SHOWN_OPEN = 20;
          const fmtNum = (n: number) => n.toLocaleString('en-GB');
          const chip: React.CSSProperties = { fontSize: '15px', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '1px 6px', border: '1px solid #14100d', color: '#14100d', whiteSpace: 'nowrap' };
          const item = (e: MpEdmEntry) => (
            <li key={`${e.role}-${e.id}`} style={{ padding: '11px 0', borderBottom: inkDivider }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                {/* Our own motion page (Cowork ENTRY 367 item 2): every motion listed here is in early_day_motions, which
                    /edms/<id> reads; Parliament's page stays in the section's sources and on the motion page. */}
                <Link href={`/edms/${e.id}`} prefetch={false} style={{ ...inkLink, fontWeight: 'bold', fontSize: '15px' }}>{e.title}</Link>
                {e.role === 'sponsor' && <span style={chip}>Sponsor</span>}
                {e.isPrayer && <span style={chip}>Prayer against regulations</span>}
                {e.isAmendment && <span style={chip}>Amendment</span>}
                {e.withdrawn && <span style={chip}>Motion withdrawn</span>}
              </div>
              <div style={{ fontSize: '15px', marginTop: '3px', color: '#14100d' }}>
                {e.role === 'started'
                  ? <>Tabled {fmtDate(e.dateTabled)}</>
                  : <>Signed {fmtDate(e.signedAt ?? e.dateTabled)}</>}
                {' · '}{fmtNum(e.signatureCount)} {e.signatureCount === 1 ? 'signature' : 'signatures'} in total
                {e.uin && <> · EDM {e.uin}</>}
              </div>
            </li>
          );
          const list = (label: string, entries: MpEdmEntry[], total: number) => {
            if (entries.length === 0) return null;
            const open = entries.slice(0, SHOWN_OPEN);
            const rest = entries.slice(SHOWN_OPEN);
            // "Motions started" and "Motions signed" each fold on phones (owner, 7 Nov 2026, PF3), so opening one, or its "Show
            // more", never shows the other as well. Nothing changes from 640px up.
            return (
              <SubFold label={label} summary={fmtNum(total)}>
                <h3 style={sectionH3}>{label} · {fmtNum(total)}</h3>
                <NoJsPager id={`edms-open-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`} always count={open.length} rows="> li" size={10}>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{open.map(item)}</ul>
                </NoJsPager>
                {rest.length > 0 && (
                  <details style={{ marginTop: '10px' }}>
                    <summary style={{ fontSize: '15px', fontWeight: 'bold', color: '#7a1612', cursor: 'pointer' }}>
                      Show {fmtNum(rest.length)} more
                    </summary>
                    <NoJsPager id={`edms-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`} always count={rest.length} rows="> li" size={10}>
                      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{rest.map(item)}</ul>
                    </NoJsPager>
                  </details>
                )}
                {total > entries.length && (
                  <p style={{ fontSize: '15px', color: '#14100d', margin: '8px 0 0' }}>
                    Showing the {fmtNum(entries.length)} most recent of {fmtNum(total)}.
                  </p>
                )}
              </SubFold>
            );
          };
          return (
            <>
              <h2 style={sectionH2}>Early Day Motions</h2>
              <SectionUpdated date={lastUpdated.edms} />
              <p style={{ fontSize: '15px', marginBottom: '12px', color: '#14100d' }}>
                <strong>Started {fmtNum(edms.startedCount)}</strong> {edms.startedCount === 1 ? 'motion' : 'motions'} · <strong>Signed {fmtNum(edms.signedCount)}</strong>
              </p>
              <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', lineHeight: 1.6, color: '#14100d', opacity: 1, border: '1px dashed rgba(20,16,13,0.45)', padding: '10px 12px', marginBottom: '8px' }}>
                Early Day Motions are formal statements MPs table in the House of Commons to put a cause or concern on record. Other MPs sign them to show support. Very few are ever debated. This covers motions tabled since the July 2024 general election. &ldquo;Sponsor&rdquo; marks the first six MPs to sign a motion. Signatures an MP later withdrew are not shown.
              </p>
              {list('Motions started', edms.started, edms.startedCount)}
              {list('Motions signed', edms.signed, edms.signedCount)}
              {/* MP1 (owner, 7 Nov 2026): from the block that sat below the sections; its latest motions are already in the lists above. */}
              <p style={{ fontSize: '15px', margin: '8px 0 0' }}><Link href={`/edms?member=${memberId}`} prefetch={false} style={{ display: 'inline-block', padding: '10px 0', color: '#14100d', textDecoration: 'underline' }}>More early day motions from this MP</Link></p>
              {edms.lastUpdated && (
                <p style={{ fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px', color: '#14100d', opacity: 1, margin: '18px 0 0' }}>
                  Early Day Motions last updated {fmtDate(edms.lastUpdated)}. Source: UK Parliament (edm.parliament.uk).
                </p>
              )}
            </>
          );
        })()}

        {active === 'interests' && (() => {
          // Register taxonomy folded into 7 themed buckets so a reader
          // can scan 'what does this MP get gifts from' without parsing
          // category numbers. Empty buckets don't render. Order chosen
          // so the high-misuse-potential categories surface first:
          // Gifts → Visits → Land → Shareholdings → Family → Indirect
          // support → Misc. Employment & earnings (Cat 1) is intentionally
          // omitted here because it's already covered on the Earnings tab
          // with a richer per-payer breakdown.
          const buckets: Array<{ key: string; label: string; match: (cat: string) => boolean }> = [
            { key: 'gifts', label: 'Gifts, benefits & hospitality',
              match: (c) => /^3\.|^5\./.test(c) },
            { key: 'visits', label: 'Visits outside the UK',
              match: (c) => /^4\./.test(c) },
            { key: 'land', label: 'Land & property portfolio',
              match: (c) => /^6\./.test(c) },
            { key: 'shares', label: 'Shareholdings',
              match: (c) => /^7\./.test(c) },
            { key: 'family', label: 'Family employment & lobbying',
              match: (c) => /^9\.|^10\./.test(c) },
            { key: 'support', label: 'Campaign & office support',
              match: (c) => /^2\./.test(c) },
            { key: 'misc', label: 'Miscellaneous',
              match: (c) => /^8\./.test(c) },
            { key: 'earnings', label: 'Employment & earnings (see Earnings tab for breakdown)',
              match: (c) => /^1\./.test(c) },
          ];
          const grouped = buckets
            .map((b) => ({ ...b, rows: interests.filter((i) => b.match(i.category_name || '')) }))
            .filter((b) => b.rows.length > 0);

          function renderRow(i: Interest, idx: number) {
            const children = Array.isArray(i.child_interests) ? i.child_interests : [];
            return (
              <li key={idx} style={{ padding: '8px 0', borderBottom: inkDivider }}>
                <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '2px' }}>{i.category_name}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{i.interest_text}</div>
                {children.length > 0 && (
                  <ul style={{ listStyle: 'none', padding: 0, marginTop: '8px', marginLeft: '12px', borderLeft: '2px solid rgba(20,16,13,0.15)' }}>
                    {children.map((c, ci) => (
                      <li key={c.id ?? ci} style={{ padding: '4px 0 4px 12px', fontSize: '15px', whiteSpace: 'pre-wrap' }}>
                        {c.interest || ''}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          }

          return (
            <>
              <h2 style={sectionH2}>Registered Interests</h2>
              <SectionUpdated date={lastUpdated.interests} />
              <p style={{ marginBottom: '16px', fontSize: '15px', lineHeight: 1.6 }}>
                Mandatory declarations under the House of Commons Register of Members&rsquo; Financial Interests. Grouped by the Register&rsquo;s own categories: items potentially material to an MP&rsquo;s parliamentary work. This is the MP&rsquo;s own disclosure, the donor side view of political donations lives on the Donations tab and may overlap with the &ldquo;Campaign &amp; office support&rdquo; section below.
              </p>
              {grouped.map((b) => (
                <section key={b.key} style={{ marginBottom: '20px' }}>
                  {/* Each group folds on its own on phones (owner, 7 Nov 2026, PF3); nothing changes from 640px up. */}
                  <SubFold label={b.label.replace(/ \(see Earnings tab for breakdown\)$/, '')} summary={countOf(b.rows.length, 'entry', 'entries')}>
                  <h3 style={{ ...sectionH3, marginTop: '8px' }}>
                    {b.label} <span style={{ fontWeight: 'normal', fontSize: '15px' }}>({b.rows.length})</span>
                  </h3>
                  <NoJsPager id={`interests-${b.key}`} always count={b.rows.length} rows="> li" rowPx={b.rows.map((i) => phoneRowPx(i.category_name, i.interest_text, ...(Array.isArray(i.child_interests) ? i.child_interests.map((c) => c.interest) : [])))} room={Math.max(800, Math.floor(3500 / grouped.length))}>
                  <ul style={{ listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: '1.7' }}>
                    {b.rows.map((i, idx) => renderRow(i, idx))}
                  </ul>
                  </NoJsPager>
                  </SubFold>
                </section>
              ))}
              {formerInterests.length > 0 && (
                <details style={{ marginBottom: '20px' }}>
                  <summary style={{ cursor: 'pointer', userSelect: 'none' }}>
                    <h3 style={{ ...sectionH3, display: 'inline', marginTop: '8px' }}>
                      No longer on the register <span style={{ fontWeight: 'normal', fontSize: '15px' }}>({formerInterests.length})</span>
                    </h3>
                  </summary>
                  <p style={{ fontSize: '15px', lineHeight: 1.6, margin: '8px 0' }}>
                    Entries that appeared in the Register of Members&rsquo; Financial Interests published since March 2024 but are no longer listed.
                  </p>
                  <NoJsPager id="interests-former" always count={formerInterests.length} rows="> li" rowPx={formerInterests.map((i) => phoneRowPx(i.category_name, i.interest_text, i.last_seen_date))} room={1500}>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px', lineHeight: '1.7' }}>
                    {formerInterests.map((i, idx) => (
                      <li key={idx} style={{ padding: '8px 0', borderBottom: inkDivider }}>
                        <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '2px' }}>{i.category_name}</div>
                        <div style={{ whiteSpace: 'pre-wrap' }}>{i.interest_text}</div>
                        {i.last_seen_date && <div style={{ fontSize: '15px', fontStyle: 'italic', marginTop: '2px' }}>Last listed {fmtDate(`${i.last_seen_date.slice(0, 10)}T12:00:00Z`)}</div>}
                      </li>
                    ))}
                  </ul>
                  </NoJsPager>
                </details>
              )}
              {/* MP1 (owner, 7 Nov 2026): the register history, once a block below the sections, last in Registered interests and a
                  fold of its own on phones. */}
              {earlierRegisters && (
                <section style={{ marginTop: '28px' }}>
                  <SubFold label="Earlier registers" summary={countOf(earlierRegistersCount, 'entry', 'entries')}>
                    <h3 style={{ ...sectionH3, marginTop: 0 }}>Earlier registers</h3>
                    {earlierRegisters}
                  </SubFold>
                </section>
              )}
            </>
          );
        })()}

        {active === 'roles' && (
          <div style={{ fontSize: '15px', lineHeight: '1.7' }}>
            <h2 style={sectionH2}>Roles</h2>
            <SectionUpdated date={lastUpdated.roles} />

            {/* MP2d (9 Nov 2026): on phones each part of Roles is a fold of its own with its count, as Registered interests'
                categories are (SubFold: native <details> under 640px; unchanged from 640px up). */}
            {spadAdvisers && <SubFold label="Special advisers" summary={countOf(spadAdvisers.rows.length, 'adviser')}><SpadAdvisersBlock rows={spadAdvisers.rows} release={spadAdvisers.release} interests={spadAdvisers.interests} leftOn={spadAdvisers.leftOn} ministerName={spadAdvisers.ministerName} gender={spadAdvisers.gender} memberId={memberId} headingStyle={sectionH3} /></SubFold>}

            {committeeMemberships.length > 0 && (
              <>
              <SubFold label="Committee memberships" summary={currentCommittees.length > 0 ? `${currentCommittees.length.toLocaleString('en-GB')} current` : countOf(formerCommittees.length, 'former membership')}>
                <h3 style={sectionH3}>Committee memberships</h3>
                {currentCommittees.length > 0 && (
                  <FirstThenAll wrap={(kids) => <ul style={{ listStyle: 'none', padding: 0, marginBottom: formerCommittees.length > 0 ? '8px' : 0 }}>{kids}</ul>} items={currentCommittees.map((m, i) => {
                      const hasPage = m.committee_id != null && COMMITTEE_ID_SET.has(m.committee_id);
                      const name = m.committee_name ?? `Committee ${m.committee_id}`;
                      return (
                        <li key={i} style={{ padding: '6px 0', borderBottom: inkDivider, display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                          {hasPage ? (
                            <Link href={`/committees/${m.committee_id}`} style={inkLink}>{name}</Link>
                          ) : (
                            <span>{name}</span>
                          )}
                          {m.role === 'Chair' && (
                            <span style={{ ...pillStyle, color: '#14100d', border: '1px solid #a64030', fontSize: '15px' }}>Chair</span>
                          )}
                        </li>
                      );
                    })
                  } />
                )}
                {formerCommittees.length > 0 && (
                  <details>
                    <summary style={{ cursor: 'pointer', fontSize: '15px', userSelect: 'none', marginBottom: '4px' }}>
                      {formerCommittees.length} former membership{formerCommittees.length !== 1 ? 's' : ''}
                    </summary>
                    <ul style={{ listStyle: 'none', padding: '4px 0 0', margin: 0 }}>
                      {formerCommittees.map((m, i) => {
                        const hasPage = m.committee_id != null && COMMITTEE_ID_SET.has(m.committee_id);
                        const name = m.committee_name ?? `Committee ${m.committee_id}`;
                        return (
                          <li key={i} style={{ padding: '4px 0', borderBottom: inkDivider }}>
                            <span style={{ display: 'flex', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
                              {hasPage ? (
                                <Link href={`/committees/${m.committee_id}`} style={inkLink}>{name}</Link>
                              ) : (
                                <span>{name}</span>
                              )}
                              {m.role === 'Chair' && (
                                <span style={{ ...pillStyle, color: '#14100d', border: '1px solid #a64030', fontSize: '15px' }}>Chair</span>
                              )}
                            </span>
                            {m.start_date && (
                              <span style={{ fontSize: '15px', fontFamily: 'monospace' }}>
                                {fmtDate(m.start_date)}{m.end_date ? ` to ${fmtDate(m.end_date)}` : ''}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </SubFold>
              </>
            )}

            {((bio?.representations?.length ?? 0) > 0 || contests.length > 0) && (
              <>
              <SubFold label="Parliamentary career" summary={countOf((bio?.representations?.length ?? 0) + contests.length, 'entry', 'entries')}>
                <h3 style={sectionH3}>Parliamentary career</h3>
                {/* Newest first for every MP (owner's approval, 22 Oct 2026); elections lost sit among the seats by date (CH1). */}
                <FirstThenAll wrap={(kids) => <ul style={{ listStyle: 'none', padding: 0 }}>{kids}</ul>} items={[
                    ...(bio?.representations ?? []).map((r) => ({ date: r.startDate || '', seat: r, contest: null as CareerEntry | null })),
                    ...contests.map((e) => ({ date: e.start as string, seat: null, contest: e })),
                  ].sort((a, b) => b.date.localeCompare(a.date)).map(({ seat: r, contest }, i) => (
                    <li key={i} style={{ padding: '6px 0', borderBottom: inkDivider }}>
                      {r ? (
                        <>
                          <strong>{r.name}</strong>
                          <div style={{ fontSize: '15px', fontFamily: 'monospace' }}>
                            {/* A seat still held: "since <date>", as posts (DX1, like CH1a). */}
                            {r.endDate ? `${fmtDate(r.startDate)}, ${fmtDate(r.endDate)}` : `since ${fmtDate(r.startDate)}`}
                            {r.endDate && r.endReason ? ` · ${r.endReason}` : ''}
                          </div>
                        </>
                      ) : (
                        <>
                          {contestTitle(contest as CareerEntry)}
                          {(contest as CareerEntry).start && (
                            <div style={{ fontSize: '15px', fontFamily: 'monospace' }}>{fmtDate((contest as CareerEntry).start as string)}</div>
                          )}
                        </>
                      )}
                    </li>
                  ))
                } />
              </SubFold>
              </>
            )}

            {([['Government posts', governmentPosts], ['Opposition posts', oppositionPosts]] as const).map(([heading, posts]) => posts.length > 0 && (
              <Fragment key={heading}>
              <SubFold label={heading} summary={countOf(posts.length, 'post')}>
                <h3 style={sectionH3}>{heading}</h3>
                {/* Each spell's dates under the name (CH1), in the style of the seats above; most recent post first (CH1a). */}
                <FirstThenAll wrap={(kids) => <ul style={{ listStyle: 'disc', paddingLeft: '20px' }}>{kids}</ul>} items={posts.map((p, i) => (
                    <li key={i}>
                      {p.name}
                      {p.spells.map((d, j) => <div key={j} style={{ fontSize: '15px', fontFamily: 'monospace' }}>{d.text}</div>)}
                    </li>
                  ))
                } />
              </SubFold>
              </Fragment>
            ))}

            {bio?.party_history && bio.party_history.length > 0 && (
              <>
              <SubFold label="Party history" summary={countOf(bio.party_history.length, 'party', 'parties')}>
                <h3 style={sectionH3}>Party history</h3>
                <FirstThenAll wrap={(kids) => <ul style={{ listStyle: 'none', padding: 0 }}>{kids}</ul>} items={bio.party_history.map((p, i) => (
                    <li key={i} style={{ padding: '4px 0' }}>
                      <strong>{p.party || p.name}</strong>
                      {(p.startDate || p.endDate) && (
                        <span style={{ marginLeft: '8px', fontSize: '15px', fontFamily: 'monospace' }}>
                          {/* A party still held: "since <date>", as seats and posts (ST1b). */}
                          {!p.endDate && p.startDate ? `since ${fmtDate(p.startDate)}` : `${p.startDate ? fmtDate(p.startDate) : '?'}, ${p.endDate ? fmtDate(p.endDate) : 'present'}`}
                        </span>
                      )}
                    </li>
                  ))
                } />
              </SubFold>
              </>
            )}

            {appgs.length > 0 && (
              <>
              <SubFold label="All-Party Parliamentary Groups officered" summary={countOf(appgs.length, 'group')}>
                <h3 style={sectionH3}>All-Party Parliamentary Groups officered</h3>
                <p style={{ fontSize: '15px', lineHeight: 1.55, marginBottom: '12px', maxWidth: '60ch' }}>
                  APPGs are unofficial groups, drawn from across the parties, that MPs run on specific topics. Each group&rsquo;s registered funders are the entities paying for its secretariat, research and events. Officers are the MPs responsible for the group. Together they are the formal lobbying channel inside Westminster, the one that doesn&rsquo;t appear on the Register of Members&rsquo; Financial Interests.
                </p>
                {appgDonorCheckFailed && (
                  <p style={{ fontSize: '15px', lineHeight: 1.55, color: '#14100d', margin: '0 0 12px', maxWidth: '60ch' }}>
                    Electoral Commission donation figures for these funders could not be loaded just now.
                  </p>
                )}
                <FirstThenAll itemPx={480} wrap={(kids) => <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px', lineHeight: 1.55 }}>{kids}</ul>} items={appgs.map((a) => (
                    <li key={a.slug} style={{ padding: '10px 0', borderBottom: inkDivider }}>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                        <strong>{a.title}</strong>
                        {a.role && (
                          <span style={{ ...pillStyle, color: '#14100d', border: `1px solid ${/chair/i.test(a.role) ? '#a64030' : 'rgba(20,16,13,0.25)'}` }}>
                            {a.role}
                          </span>
                        )}
                        {a.category && (
                          <span style={{ fontSize: '15px' }}>{a.category}</span>
                        )}
                      </div>
                      {a.secretariat && (() => {
                        // The shared slug rule (ENTRY 1050: this copy dropped only straight apostrophes, so a name with a
                        // curly one linked to a 404, e.g. 'Showmen’s Guild').
                        const secSlug = secretariatNameToSlug(a.secretariat);
                        return (
                          <div style={{ fontSize: '15px', marginTop: '4px' }}>
                            <span >Secretariat:</span>{' '}
                            <Link href={`/secretariats/${secSlug}`} style={inkLink}>{a.secretariat}</Link>
                          </div>
                        );
                      })()}
                      {a.funders.length > 0 && (
                        <details style={{ marginTop: '6px', fontSize: '15px' }}>
                          <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', color: '#7a1612' }}>
                            Funders of this group ({a.funders.length})
                          </summary>
                          <ul style={{ listStyle: 'none', padding: '6px 0 0 12px', borderLeft: '2px solid rgba(122,22,18,0.25)', marginLeft: '6px', marginTop: '4px' }}>
                            {a.funders.slice(0, 20).map((f, i) => (
                              <li key={i} style={{ padding: '4px 0', fontSize: '15px' }}>
                                <strong>{f.source}</strong>
                                {appgAmount(f) && <span > · {appgAmount(f)}</span>}
                                {f.ecMatch && f.ecMatch.donationCount > 0 && (
                                  <span style={{ marginLeft: '6px', ...pillStyle, color: '#7a1612', border: '1px solid #7a1612', fontSize: '15px' }} title="Also a registered political donor under this name in Electoral Commission records">
                                    Also donates · {fmtMoney(f.ecMatch.totalAmount)} · {f.ecMatch.donationCount}×
                                  </span>
                                )}
                                {f.description && (
                                  <div style={{ marginTop: '2px', whiteSpace: 'pre-wrap' }}>{f.description}</div>
                                )}
                              </li>
                            ))}
                            {a.funders.length > 20 && (
                              <li >… and {a.funders.length - 20} more</li>
                            )}
                          </ul>
                        </details>
                      )}
                    </li>
                  ))
                } />
                <AppgSource />
              </SubFold>
              </>
            )}
          </div>
        )}

        {active === 'earnings' && (() => {
          // Per-payer breakdown of outside earnings — extracted from the
          // Category 1 "Employment and earnings" register declarations
          // we already pass in via `interests`. Matches the parsing logic
          // in scripts/backfill-outside-earnings.js so the totals here
          // reconcile with mp_outside_earnings_summary.
          const AMOUNT_RE = /£\s*([\d,]+(?:\.\d{1,2})?)/g;
          const PAYER_RE = /(?:^|\|)\s*Payer:\s*([^|]+?)(?:\s*\(|\s*\|\s*ACOBA|$)/i;
          const ROLE_RE = /Role,?\s*work\s*or\s*services:\s*([^\r\n|]+)/i;
          const ACOBA_RE = /ACOBA\s*consulted:\s*(Yes|No)/i;
          const FROM_RE = /From:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
          const UNTIL_RE = /Until:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i;
          const HOURS_RE = /Hours:\s*([\d.,]+)\s*hr?s?/i;
          const DONATED_RE = /Donated to:/i;
          const FX_RE = /converted from|spot rate|the original currency/i;

          function parseUkDate(s: string): Date | null {
            const d = new Date(s);
            return Number.isNaN(d.getTime()) ? null : d;
          }

          const cat1 = interests.filter((i) => /employment and earnings/i.test(i.category_name));
          type Row = {
            payer: string;
            roles: Set<string>;
            total: number;
            count: number;
            hours: number;
            acoba: 'Yes' | 'No' | null;
            donated: boolean;
            fx: boolean;
            fromDate: Date | null;
            untilDate: Date | null;
            anyOngoing: boolean;     // any role with no Until date
          };
          const byPayer = new Map<string, Row>();

          for (const i of cat1) {
            const raw = String(i.interest_text || '').replace(/\r\n/g, '|');
            const pm = PAYER_RE.exec(raw);
            const payer = (pm ? pm[1].split(',')[0].trim() : '(unspecified payer)');
            const rm = ROLE_RE.exec(raw);
            const role = rm ? rm[1].trim() : '';
            const am = ACOBA_RE.exec(raw);
            const acoba = am ? (am[1] as 'Yes' | 'No') : null;
            const fm = FROM_RE.exec(raw);
            const fromDate = fm ? parseUkDate(fm[1]) : null;
            const um = UNTIL_RE.exec(raw);
            const untilDate = um ? parseUkDate(um[1]) : null;

            // Represent every declared Category 1 role, even when no payment
            // amount is disclosed (directorships / shareholdings register the
            // role but not the income). Without this they vanish entirely:
            // the Interests tab omits Category 1, and the Earnings tab only
            // counted entries that carried a £ amount.
            const entry = byPayer.get(payer) ?? {
              payer,
              roles: new Set<string>(),
              total: 0, count: 0, hours: 0,
              acoba: null, donated: false, fx: false,
              fromDate: null, untilDate: null, anyOngoing: false,
            };
            if (role) entry.roles.add(role);
            if (acoba && !entry.acoba) entry.acoba = acoba;
            if (fromDate && (!entry.fromDate || fromDate < entry.fromDate)) entry.fromDate = fromDate;
            if (untilDate && (!entry.untilDate || untilDate > entry.untilDate)) entry.untilDate = untilDate;
            if (!untilDate) entry.anyOngoing = true;
            byPayer.set(payer, entry);

            const children = Array.isArray(i.child_interests) ? i.child_interests : [];
            for (const c of children) {
              const text = String(c.interest || '');
              const ms = [...text.matchAll(AMOUNT_RE)];
              let subtotal = 0;
              for (const mm of ms) subtotal += parseFloat(mm[1].replace(/,/g, ''));
              if (subtotal === 0 && ms.length === 0) continue;

              const hm = HOURS_RE.exec(text);
              const hours = hm ? parseFloat(hm[1].replace(/,/g, '')) || 0 : 0;
              const childUntilM = UNTIL_RE.exec(text);
              const childUntil = childUntilM ? parseUkDate(childUntilM[1]) : null;
              const effectiveUntil = childUntil || untilDate;

              entry.total += subtotal;
              entry.count += 1;
              entry.hours += hours;
              if (DONATED_RE.test(text)) entry.donated = true;
              if (FX_RE.test(text)) entry.fx = true;
              if (effectiveUntil && (!entry.untilDate || effectiveUntil > entry.untilDate)) entry.untilDate = effectiveUntil;
              if (!effectiveUntil) entry.anyOngoing = true;
            }
          }
          const rows = Array.from(byPayer.values()).sort((a, b) => b.total - a.total);

          function isActiveRow(r: Row): boolean {
            if (r.anyOngoing) return true;
            // The stated Until day (its own calendar day, as parsed) against today's London day (F07): current through it.
            const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            return r.untilDate ? ymd(r.untilDate) >= today : false;
          }

          // Earnings in the role of MP (salary + ministerial supplement) are
          // kept separate from outside/second-job earnings rather than folded
          // into one headline. Roles registered with no income figure
          // (directorships, shareholdings) surface as zero-total payer rows;
          // the pay is real but undisclosed, so the outside-earnings figure
          // understates the true amount and is flagged where those rows exist.
          const mpEarningsTotal = (earnings.base || 0) + (earnings.ministerial || 0);
          // Pay from ministerial_salary_rates (owner, 7 Nov 2026, N1): the MP salary with its source and date, and a minister's
          // claimed salary with the entitled amount and GOV.UK's table. A post not yet filed shows "being updated" and no total.
          const undisclosedRoleCount = rows.filter((r) => r.total === 0).length;

          return (
            <>
              <h2 style={sectionH2}>Earnings</h2>
              <SectionUpdated date={lastUpdated.earnings} />
              <ul style={{ listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: '1.8' }}>
                <li><strong>Base MP salary{earnings.base_source ? ` (${earnings.base_source})` : ''}:</strong> {fmtMoney(earnings.base)}</li>
                {earnings.ministerial_text && <li><strong>Ministerial salary:</strong> {earnings.ministerial_text}</li>}
                {earnings.ministerial_pending && <li><strong>Ministerial salary:</strong> being updated from GOV.UK.</li>}
                {!earnings.ministerial_pending && <li style={{ marginTop: '12px', fontSize: '20px' }}><strong>Total earnings as an MP:</strong> {fmtMoney(mpEarningsTotal)}</li>}
                <li style={{ fontSize: '15px', color: '#14100d' }}>Salary paid in connection with the role of MP. This is not a measure of total wealth.</li>
                {memberId === 5158 && (
                  <li style={{ marginTop: '12px', fontSize: '15px', color: '#14100d' }}>
                    Donates his net MP salary each month to a different Great Yarmouth charity, a public commitment he has kept. On the {fmtMoney(earnings.base)} base salary that is roughly £5,600 a month after income tax and National Insurance.
                  </li>
                )}
                <li style={{ marginTop: '16px' }}><strong>Declared outside earnings:</strong> {fmtMoney(earnings.outside)} ({earnings.outside_claim_count} payments from {earnings.outside_source_count} sources)</li>
                {undisclosedRoleCount > 0 && (
                  <li style={{ fontSize: '15px', color: '#14100d' }}>
                    Plus {undisclosedRoleCount} registered {undisclosedRoleCount === 1 ? 'role that declares' : 'roles that declare'} no income (typically directorships or shareholdings), so actual outside earnings are higher than the figure shown.
                  </li>
                )}
                <li style={{ marginTop: '16px', fontSize: '15px', color: '#14100d' }}>
                  {earnings.public_spend_year
                    ? <>Public spend (IPSA, {fmtExpenseYear(earnings.public_spend_year)}): {fmtMoney(earnings.public_spend)}</>
                    : <>Public spend (IPSA): none published yet</>}
                </li>
              </ul>

              <div style={{ marginTop: '28px', padding: '18px 20px', border: '1px solid rgba(20,16,13,0.25)', borderTop: '3px solid #7a1612', background: 'rgba(107,36,23,0.03)' }}>
                <p style={{ margin: '0 0 8px', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.18em', color: '#7a1612' }}>
                  Declared donations
                </p>
                <MoneyCountUp
                  value={declaredDonations.total}
                  style={{ fontSize: 'clamp(30px, 5vw, 44px)', fontWeight: 700, lineHeight: 1, letterSpacing: '-0.01em', color: '#14100d' }}
                />
                <p style={{ margin: '12px 0 0', fontSize: '15px', lineHeight: 1.6, color: '#14100d' }}>
                  {declaredDonations.entryCount > 0 ? (
                    <>
                      Total across <strong>{declaredDonations.entryCount}</strong>{' '}
                      {declaredDonations.entryCount === 1 ? 'donation' : 'donations'}{' '}
                      declared by this MP in the Register of Members&rsquo; Financial Interests (Category 2){declaredDonations.asOf ? <>, as of <strong>{fmtDate(declaredDonations.asOf)}</strong></> : null}.
                    </>
                  ) : (
                    <>This MP has no donations recorded in their Register of Members&rsquo; Financial Interests entry (Category 2).</>
                  )}
                </p>
                <p style={{ margin: '8px 0 0', fontSize: '15px', lineHeight: 1.55, color: '#14100d' }}>
                  Only figures declared in the Register. Electoral Commission donations to the party appear on the Donations tab and
                  are not included here. Amounts under investigation or not on the register are excluded.
                </p>
              </div>

              {rows.length > 0 && (
                <>
                <SubFold label="Outside roles and earnings by payer" summary={countOf(rows.length, 'payer')}>
                  <h3 style={{ ...sectionH3, marginTop: '28px' }}>Outside roles &amp; earnings by payer</h3>
                  <p style={{ fontSize: '15px', marginBottom: '8px', lineHeight: 1.5 }}>Includes every Category 1 declaration. Directorships and shareholdings register the role but not the income, so they show as &ldquo;Not disclosed&rdquo;.</p>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginBottom: '8px', tableLayout: 'auto' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid rgba(20,16,13,0.4)', textAlign: 'left' }}>
                        <th style={thStyle}>Payer / role</th>
                        <th className="mp-col-wide" style={thStyle}>Payments</th>
                        <th className="mp-col-wide" style={thStyle}>Hours</th>
                        <th className="mp-col-wide" style={{ ...thStyle, textAlign: 'right' }}>£/hr</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>Total paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const active = isActiveRow(r);
                        const hourly = r.hours > 0 ? r.total / r.hours : null;
                        const roleList = Array.from(r.roles).slice(0, 3).join(' · ');
                        // Phones (640 px and below): the Payments, Hours and £/hr cells are hidden and the same values,
                        // formatted the same way, show in one line under the payer (owner, 31 Oct 2026).
                        const inlineFacts = [
                          r.count > 0 ? `${r.count} payment${r.count === 1 ? '' : 's'}` : null,
                          r.hours > 0 ? `${r.hours.toLocaleString('en-GB')} hours` : null,
                          hourly !== null ? `${fmtMoney(hourly)} an hour` : null,
                        ].filter(Boolean).join(' · ');
                        return (
                          <tr key={r.payer} style={{ borderBottom: inkDivider, verticalAlign: 'top' }}>
                            <td style={{ padding: '6px 4px' }}>
                              <div style={{ fontWeight: 'bold' }}>{r.payer}</div>
                              {roleList && (
                                <div style={{ fontSize: '15px', marginTop: '2px' }}>{roleList}</div>
                              )}
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                                {/* Status badge */}
                                <span style={{ ...pillStyle, color: '#14100d', border: `1px solid ${active ? '#4a8a3a' : 'rgba(20,16,13,0.25)'}` }}>
                                  {active ? 'Active' : 'Ended'}
                                </span>
                                {/* ACOBA */}
                                {r.acoba && (
                                  <span style={{ ...pillStyle, color: '#14100d', border: `1px solid ${r.acoba === 'Yes' ? 'rgba(20,16,13,0.25)' : '#a64030'}` }}>
                                    ACOBA: {r.acoba}
                                  </span>
                                )}
                                {/* Donated to charity */}
                                {r.donated && (
                                  <span style={{ ...pillStyle, color: '#14100d', border: '1px solid #4a8a3a' }}>↻ Donated</span>
                                )}
                                {/* FX-converted note */}
                                {r.fx && (
                                  <span style={{ ...pillStyle, color: '#14100d', border: '1px solid rgba(20,16,13,0.25)' }} title="Amount converted from another currency">
                                    £ converted
                                  </span>
                                )}
                              </div>
                              {inlineFacts && <div className="mp-col-inline">{inlineFacts}</div>}
                            </td>
                            <td className="mp-col-wide" style={{ padding: '6px 4px', fontFamily: 'monospace' }}>{r.count > 0 ? r.count : 'n/a'}</td>
                            <td className="mp-col-wide" style={{ padding: '6px 4px', fontFamily: 'monospace' }}>{r.hours > 0 ? r.hours.toLocaleString('en-GB') : null}</td>
                            <td className="mp-col-wide" style={{ padding: '6px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              {hourly !== null ? fmtMoney(hourly) : null}
                            </td>
                            <td style={{ padding: '6px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 'bold' }}>{r.count > 0 ? fmtMoney(r.total) : <span style={{ fontWeight: 'normal' }}>Not disclosed</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </SubFold>
                </>
              )}

              {/* MP2d: the notes on how the figures are set, in a fold of their own on phones. */}
              <SubFold label="How these figures are set">
              <p style={{ marginTop: '20px', fontSize: '15px', lineHeight: 1.55 }}>
                Base salary is set by IPSA and reviewed annually each 1 April. A minister&rsquo;s salary is the amount they claim, as GOV.UK publishes it, with the amount they are entitled to by law beside it; ministers have chosen to claim less. Outside earnings come from the Register of Members&rsquo; Financial Interests and reflect cumulative declarations since the July 2024 general election; the Register is updated as MPs declare, typically within two weeks of the payment. Public spend is the most recent closed IPSA financial year on file, the current year is not totalled until IPSA reconciles year end.
              </p>
              {rows.some((r) => r.acoba) && (
                <p style={{ marginTop: '12px', fontSize: '15px', lineHeight: 1.55 }}>
                  <strong>ACOBA</strong> is the Advisory Committee on Business Appointments, the independent body that vets new jobs taken by former ministers and senior officials in the two years after they leave government. It reviews each role for conflicts of interest and can recommend conditions such as lobbying bans or waiting periods, though it cannot block an appointment. &ldquo;ACOBA: Yes&rdquo; means the appointment was submitted for review; &ldquo;ACOBA: No&rdquo; means it was not, which is sometimes legitimate (the rules did not apply) and sometimes a story (a former minister bypassing the vetting).
                </p>
              )}
              </SubFold>
            </>
          );
        })()}

        {active === 'donations' && (() => {
          // Until the data has arrived (not only while a request is open), so the tab never shows the empty state first.
          if (donationsLoading || donationsPayload === null) return (
            <div style={{ padding: '60px 0', textAlign: 'center', color: '#14100d', fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px' }}>
              Loading donations...
            </div>
          );
          // Shadow props with lazily-fetched data
          const donations = donationsPayload?.donations ?? [];
          const donorOtherRecipients = donationsPayload?.donorOtherRecipients ?? [];
          const sectorCrossRef = donationsPayload?.sectorCrossRef ?? [];
          const constituencyDonations = donationsPayload?.constituencyDonations ?? [];
          const notKeptDonations = donationsPayload?.notKeptDonations ?? [];
          const notKeptTotal = notKeptDonations.reduce((s, d) => s + (Number(d.amount) || 0), 0);
          const donorProfiles = donationsPayload?.donorProfiles ?? {};
          // EC donations directed at this MP (recipient_type IN ('MP - Member
          // of Parliament', 'Regulated Donee', ...) AND recipient_name fuzzy-
          // matched in the server query). Aggregate + per-donor + flagged
          // rows (returned / impermissible / concealed) surfaced separately.
          const total = donations.reduce((s, d) => s + (Number(d.amount) || 0), 0);
          const cashTotal = donations.reduce((s, d) => s + (d.nature?.toLowerCase().includes('cash') ? (Number(d.amount) || 0) : 0), 0);
          const nonCashTotal = total - cashTotal;
          const prePollTotal = donations.reduce((s, d) => s + (d.is_reported_pre_poll === true ? (Number(d.amount) || 0) : 0), 0);
          // The flags count every donation, kept or not (ENTRY 1425: not kept ones come apart, in notKeptDonations).
          const returned = [...donations, ...notKeptDonations].filter((d) => d.returned_date);
          const impermissible = [...donations, ...notKeptDonations].filter((d) => d.impermissibility_reason);
          const concealed = donations.filter((d) => d.attempted_concealment);
          // Other-recipients lookup keyed by donor name, computed server-side
          // so this is a cheap O(1) probe inside the render.
          const otherByDonor = new Map<string, Array<{ recipient: string; total: number }>>();
          for (const o of donorOtherRecipients) otherByDonor.set(o.donor_name, o.recipients);

          const byDonor = new Map<string, { name: string; total: number; count: number; first: string | null; last: string | null; donor_type: string | null; crn: string | null; trust: boolean }>();
          for (const d of donations) {
            const name = (d.donor_name || '(anonymous)').trim() || '(anonymous)';
            const v = Number(d.amount) || 0;
            const existing = byDonor.get(name) ?? { name, total: 0, count: 0, first: null, last: null, donor_type: null, crn: null, trust: false };
            existing.total += v;
            existing.count += 1;
            const dateStr = d.accepted_date || d.received_date;
            if (dateStr) {
              if (!existing.first || dateStr < existing.first) existing.first = dateStr;
              if (!existing.last || dateStr > existing.last) existing.last = dateStr;
            }
            if (!existing.donor_type && d.donor_type) existing.donor_type = d.donor_type;
            const crnNorm = (d.company_registration_number || '').trim();
            if (!existing.crn && crnNorm) existing.crn = crnNorm;
            if (!existing.trust && (d.trust_name || d.trust_creator_name)) existing.trust = true;
            byDonor.set(name, existing);
          }
          const donorRows = Array.from(byDonor.values()).sort((a, b) => b.total - a.total);

          // Concentration: top 3 donors' share of total
          const top3 = donorRows.slice(0, 3).reduce((s, r) => s + r.total, 0);
          const concentrationPct = total > 0 ? (top3 / total) * 100 : 0;
          const prePollPct = total > 0 ? (prePollTotal / total) * 100 : 0;

          // Cumulative running totals per donor — sort each donor's
          // donations chronologically and accumulate; map keyed by donation id.
          const cumulativeById = new Map<number, number>();
          {
            const perDonor = new Map<string, Donation[]>();
            for (const d of donations) {
              const name = (d.donor_name || '(anonymous)').trim() || '(anonymous)';
              if (!perDonor.has(name)) perDonor.set(name, []);
              perDonor.get(name)!.push(d);
            }
            for (const list of perDonor.values()) {
              const sorted = list.slice().sort((a, b) => {
                const ad = a.accepted_date || a.received_date || a.reported_date || '';
                const bd = b.accepted_date || b.received_date || b.reported_date || '';
                if (ad === bd) return 0;
                return ad < bd ? -1 : 1;
              });
              let running = 0;
              for (const d of sorted) {
                running += Number(d.amount) || 0;
                cumulativeById.set(d.id, running);
              }
            }
          }

          return (
            <>
              <h2 style={sectionH2}>Donations</h2>
              <SectionUpdated date={lastUpdated.donations} />

              {/* Short summary at the top of the tab; the full critique
                  lives at /explainers/donations and is linked below. */}
              <section style={{ marginBottom: '20px', padding: '14px 16px', background: 'rgba(20,16,13,0.04)', borderLeft: '3px solid #7a1612' }}>
                <p style={callPLast}>
                  These are the donations declared to the Electoral Commission and Parliament&rsquo;s register. Donations of £500 or less need not be declared, and nobody independently audits what is reported.
                </p>
                <p style={{ margin: '10px 0 0 0', fontFamily: 'var(--font-special-elite), monospace', fontSize: '15px' }}>
                  <Link href="/explainers/donations" className="og-tap" style={{ color: '#7a1612', textDecoration: 'underline' }}>
                    How donation rules work &rarr;
                  </Link>
                </p>
              </section>

              <p style={{ marginBottom: '8px', fontSize: '15px' }}>
                <strong>{fmtMoney(total)}</strong> directed at this MP personally across {donations.length.toLocaleString()} donation{donations.length === 1 ? '' : 's'} from {donorRows.length.toLocaleString()} donor{donorRows.length === 1 ? '' : 's'}.
                {donorRows.length >= 3 && (
                  <> Top 3 donors account for <strong>{concentrationPct.toFixed(1)}%</strong> of all donations.</>
                )}
                {prePollTotal > 0 && (
                  <> Declared during an election campaign: <strong>{prePollPct.toFixed(1)}%</strong>.</>
                )}
              </p>

              {/* ENTRY 1425 (owner approved): donations not kept, left out of the figures above and listed on their own. */}
              {notKeptDonations.length > 0 && (
                <section style={{ marginBottom: '20px' }}>
                  <h3 style={{ ...sectionH3, marginTop: 0, marginBottom: '6px' }}>{notKeptHeading(false)}</h3>
                  <p style={{ ...callP, marginBottom: '6px' }}>
                    {notKeptDonations.length.toLocaleString('en-GB')} donation{notKeptDonations.length === 1 ? '' : 's'}, {exactPounds(notKeptTotal)} in all, not counted above.
                  </p>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginTop: '8px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(20,16,13,0.3)', textAlign: 'left' }}>
                        <th style={thStyle}>Donor</th>
                        <th style={thStyle}>Date</th>
                        <th style={{ ...thStyle, textAlign: 'right' }}>Amount</th>
                        <th style={thStyle}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {notKeptDonations.map((d, i) => (
                        <tr key={`${d.ec_ref ?? ''}-${i}`} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                          <td style={{ padding: '4px 4px' }}>{(d.donor_name || '').trim() || '(anonymous)'}</td>
                          <td style={{ padding: '4px 4px', whiteSpace: 'nowrap' }}>{fmtDate(d.accepted_date || d.received_date)}</td>
                          <td style={{ padding: '4px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 'bold' }}>{exactPounds(Number(d.amount) || 0)}</td>
                          <td style={{ padding: '4px 4px' }}>{notKeptStatus(d)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}

              {/* Constituency-association donations — the indirect
                  channel that bypasses MP-direct accounting. Rendered
                  before the by-donor table so readers see the bigger
                  number for MPs whose money flows through the local
                  party. */}
              {constituencyDonations.length > 0 && (() => {
                const localTotal = constituencyDonations.reduce((s, d) => s + (Number(d.amount) || 0), 0);
                const localDonorSet = new Set(constituencyDonations.map((d) => (d.donor_name || '').trim()).filter((n) => n));
                // Per-donor roll-up
                const localByDonor = new Map<string, { name: string; total: number; count: number }>();
                for (const d of constituencyDonations) {
                  const name = (d.donor_name || '(anonymous)').trim() || '(anonymous)';
                  const ex = localByDonor.get(name) ?? { name, total: 0, count: 0 };
                  ex.total += Number(d.amount) || 0;
                  ex.count += 1;
                  localByDonor.set(name, ex);
                }
                const localDonorRows = Array.from(localByDonor.values()).sort((a, b) => b.total - a.total);
                return (
                  <section style={{ marginBottom: '24px', padding: '14px 16px', background: 'rgba(20,16,13,0.04)', borderLeft: '3px solid #7a4a16' }}>
                    <h3 style={{ ...sectionH3, marginTop: 0, marginBottom: '6px' }}>
                      Plus {fmtMoney(localTotal)} to this MP&rsquo;s local constituency party
                    </h3>
                    <p style={{ fontSize: '15px', lineHeight: 1.55, marginBottom: '12px' }}>
                      {constituencyDonations.length.toLocaleString()} donation{constituencyDonations.length === 1 ? '' : 's'} from {localDonorSet.size.toLocaleString()} donor{localDonorSet.size === 1 ? '' : 's'}, recorded against the local constituency association rather than against the MP individually. This is the channel through which the majority of substantive funding to MPs of the major parties flows. Same donors, same political effect, different accounting envelope.
                    </p>
                    <details>
                      <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', fontSize: '15px', padding: '6px 0' }}>
                        Top donors to this MP&rsquo;s local association ({localDonorRows.length})
                      </summary>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginTop: '8px' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid rgba(20,16,13,0.3)', textAlign: 'left' }}>
                            <th style={thStyle}>Donor</th>
                            <th className="mp-col-wide" style={thStyle}>Donations</th>
                            <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {localDonorRows.slice(0, 50).map((d) => {
                            const sector = sectorFor(d.name);
                            return (
                              <tr key={d.name} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                                <td style={{ padding: '4px 4px' }}>
                                  <strong>{d.name}</strong>
                                  {sector && (
                                    <span style={{ marginLeft: '6px', ...pillStyle, color: sector.colour, border: `1px solid ${sector.colour}` }}>{sector.label}</span>
                                  )}
                                  <div className="mp-col-inline">{d.count} donation{d.count === 1 ? '' : 's'}</div>
                                </td>
                                <td className="mp-col-wide" style={{ padding: '4px 4px', fontFamily: 'monospace' }}>{d.count}</td>
                                <td style={{ padding: '4px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 'bold' }}>{fmtMoney(d.total)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {localDonorRows.length > 50 && <p style={{ padding: '4px 0', fontSize: '15px' }}>Showing top 50 of {localDonorRows.length}.</p>}
                    </details>
                  </section>
                );
              })()}

              {(returned.length > 0 || impermissible.length > 0 || concealed.length > 0) && (
                <section style={{ marginBottom: '20px', padding: '10px 12px', border: '1px solid #a64030', background: 'rgba(166,64,48,0.06)' }}>
                  <h3 style={{ ...sectionH3, marginTop: 0, marginBottom: '6px', color: '#14100d' }}>Flagged</h3>
                  <ul style={{ listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: 1.7 }}>
                    {returned.length > 0 && (
                      <li><strong>{returned.length}</strong> donation{returned.length === 1 ? '' : 's'} returned to donor totalling {fmtMoney(returned.reduce((s, d) => s + (Number(d.amount) || 0), 0))}</li>
                    )}
                    {impermissible.length > 0 && (
                      <li><strong>{impermissible.length}</strong> recorded as impermissible (e.g. donor not on the UK electoral register) totalling {fmtMoney(impermissible.reduce((s, d) => s + (Number(d.amount) || 0), 0))}</li>
                    )}
                    {concealed.length > 0 && (
                      <li><strong>{concealed.length}</strong> cases of attempted concealment totalling {fmtMoney(concealed.reduce((s, d) => s + (Number(d.amount) || 0), 0))}</li>
                    )}
                  </ul>
                </section>
              )}

              <h3 style={sectionH3}>By donor</h3>
              <NoJsPager id="donations-donors" always count={donorRows.length} rows="> tbody > tr" size={10}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginBottom: '20px', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid rgba(20,16,13,0.4)', textAlign: 'left' }}>
                    <th style={thStyle}>Donor</th>
                    <th className="mp-col-wide" style={thStyle}>Donations</th>
                    <th className="mp-col-wide" style={thStyle}>First</th>
                    <th className="mp-col-wide" style={thStyle}>Last</th>
                    <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {donorRows.map((d) => {
                    const sector = sectorFor(d.name);
                    const others = otherByDonor.get(d.name) ?? [];
                    // The donor's page, only when /donors/<slug> can find this donor (lib/donor-slug.ts, 24 Oct 2026);
                    // otherwise the name is shown without a link rather than linking to a 404.
                    const donorSlug = donorPageSlug(d.name);
                    // Month and year of the first and latest donation, computed once and used by both the First and
                    // Latest cells and the phone line under the donor, so the two can never differ (owner, 31 Oct 2026).
                    const firstLabel = d.first ? shortMonthYear(d.first) : null;
                    const lastLabel = d.last ? shortMonthYear(d.last) : null;
                    return (
                      <tr key={d.name} style={{ borderBottom: inkDivider, verticalAlign: 'top' }}>
                        <td style={{ padding: '5px 4px' }}>
                          <div style={{ fontWeight: 'bold' }}>
                            {donorSlug ? <Link href={`/donors/${donorSlug}`} style={inkLink}>{d.name}</Link> : d.name}
                            {/* The company number as plain text; its Companies House record is in this tab's Sources fold
                                (owner, Cowork ENTRY 422, 20 Nov 2026). */}
                            {d.crn && <span style={{ fontSize: '15px', fontWeight: 'normal' }}> (company {d.crn})</span>}
                          </div>
                          {/* Who the donor is, from the donor background (lib/donor-profile.ts), where one exists. */}
                          {donorSlug && donorProfiles[donorSlug] && (
                            <div style={{ fontSize: '15px', color: '#14100d', marginTop: '3px', overflowWrap: 'anywhere' }}>
                              {donorProfiles[donorSlug]}{' '}
                              <Link href={`/donors/${donorSlug}`} style={inkLink}>More about this donor</Link>
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '3px' }}>
                            {d.donor_type && (
                              <span style={{ ...pillStyle, color: '#14100d', border: '1px solid rgba(20,16,13,0.25)' }}>{d.donor_type}</span>
                            )}
                            {sector && (
                              <span style={{ ...pillStyle, color: sector.colour, border: `1px solid ${sector.colour}` }}>{sector.label}</span>
                            )}
                            {d.trust && (
                              <span style={{ ...pillStyle, color: '#14100d', border: '1px solid #7a4a16' }} title="One or more donations from this donor was paid via a trust">↻ via trust</span>
                            )}
                          </div>
                          <div className="mp-col-inline">{d.count} donation{d.count === 1 ? '' : 's'}{d.first ? `, ${firstLabel}` : ''}{d.last && lastLabel !== firstLabel ? ` to ${lastLabel}` : ''}</div>
                          {others.length > 0 && (
                            <div style={{ fontSize: '15px', marginTop: '4px' }}>
                              Also funds:{' '}
                              {others.map((o, i) => (
                                <span key={o.recipient}>
                                  {i > 0 && ', '}
                                  {o.recipient}
                                  <span > ({fmtMoney(o.total)})</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="mp-col-wide" style={{ padding: '5px 4px', fontFamily: 'monospace' }}>{d.count}</td>
                        <td className="mp-col-wide" style={{ padding: '5px 4px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{firstLabel}</td>
                        <td className="mp-col-wide" style={{ padding: '5px 4px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{lastLabel}</td>
                        <td style={{ padding: '5px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 'bold' }}>{fmtMoney(d.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </NoJsPager>

              {sectorCrossRef.length > 0 && (() => {
                const totalByKey = new Map<string, { total: number; donors: Set<string> }>();
                for (const d of donations) {
                  const sec = sectorFor((d.donor_name || '').trim());
                  if (!sec) continue;
                  const ex = totalByKey.get(sec.label.toLowerCase()) ?? { total: 0, donors: new Set<string>() };
                  ex.total += Number(d.amount) || 0;
                  if (d.donor_name) ex.donors.add(d.donor_name);
                  totalByKey.set(sec.label.toLowerCase(), ex);
                }
                return (
                  <section style={{ marginBottom: '24px', padding: '14px 16px', background: 'rgba(122,22,18,0.05)', borderLeft: '3px solid #7a1612' }}>
                    <h3 style={{ ...sectionH3, marginTop: 0, marginBottom: '8px' }}>Voted on bills touching their donor sectors</h3>
                    <p style={{ fontSize: '15px', lineHeight: 1.55, marginBottom: '12px' }}>
                      Each block below pairs a sector this MP received money from with every Commons division they voted on that touched that sector. Both halves of this data are public, the comparison is not. Read it and decide whether the pattern is coincidence or alignment.
                    </p>
                    {sectorCrossRef.map((s) => {
                      const stat = totalByKey.get(s.label.toLowerCase());
                      return (
                        <div key={s.key} style={{ marginBottom: '20px' }}>
                          <div style={{ display: 'flex', gap: '12px', alignItems: 'baseline', flexWrap: 'wrap', borderBottom: `2px solid ${s.colour}`, paddingBottom: '4px', marginBottom: '8px' }}>
                            <span style={{ ...pillStyle, color: '#14100d', border: `1px solid ${s.colour}`, fontSize: '15px' }}>{s.label}</span>
                            {stat && (
                              <span style={{ fontSize: '15px' }}>
                                {fmtMoney(stat.total)} from {stat.donors.size} donor{stat.donors.size === 1 ? '' : 's'} · {s.votes.length} sector vote{s.votes.length === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                          {/* 10 a screen on phones, JavaScript on and off (owner, 7 Nov 2026, PF3). */}
                          <NoJsPager id={`donor-votes-${s.key}`} always count={Math.min(s.votes.length, 20)} rows="> li" size={10}>
                          <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px', lineHeight: 1.55 }}>
                            {s.votes.slice(0, 20).map((v) => {
                              const dateText = v.division_date ? shortDayMonthYear(v.division_date) : '';
                              const voteColour = v.vote_type === 'aye' ? '#4a8a3a' : v.vote_type === 'no' ? '#a64030' : 'rgba(20,16,13,0.6)';
                              const slug = v.division_date_only && v.division_number != null
                                ? `pw-${v.division_date_only}-${v.division_number}-commons`
                                : null;
                              return (
                                <li key={v.id} style={{ padding: '4px 0', borderBottom: inkDivider, display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                                  <span style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{dateText}</span>
                                  {slug ? (
                                    <Link href={`/divisions/${slug}`} style={{ ...inkLink, fontSize: '15px' }}>{v.division_title}</Link>
                                  ) : (
                                    <span>{v.division_title}</span>
                                  )}
                                  <span style={{ marginLeft: 'auto', color: voteColour, fontFamily: 'monospace', fontWeight: 'bold', textTransform: 'uppercase' }}>{v.vote_type}</span>
                                  {v.is_rebellion && <span style={{ color: '#7a1612', fontSize: '15px', fontWeight: 'bold' }}>REBEL</span>}
                                </li>
                              );
                            })}
                          </ul>
                          </NoJsPager>
                          {s.votes.length > 20 && (
                            <p style={{ fontSize: '15px', margin: '4px 0 0 0' }}>Showing 20 of {s.votes.length}.</p>
                          )}
                        </div>
                      );
                    })}
                  </section>
                );
              })()}

              {donations.length > 0 && (
                <details style={{ marginBottom: '20px' }}>
                  <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', fontSize: '15px', padding: '6px 0' }}>
                    Every donation chronologically ({donations.length})
                  </summary>
                  <div style={{ marginTop: '8px' }}>
                    {donations
                      .slice()
                      .sort((a, b) => {
                        // Newest first by the same date-resolution logic the row displays.
                        // Server-side `.order('accepted_date', desc)` doesn't agree with the
                        // displayed date when accepted_date is NULL but received_date is set.
                        const ad = a.accepted_date || a.received_date || a.reported_date || '';
                        const bd = b.accepted_date || b.received_date || b.reported_date || '';
                        if (ad === bd) return 0;
                        return ad < bd ? 1 : -1;
                      })
                      .slice(0, 200)
                      .map((d) => {
                      const date = d.accepted_date || d.received_date || d.reported_date;
                      const dateText = date ? new Date(date).toLocaleDateString('en-GB', { timeZone: 'Europe/London' }) : '';
                      const crn = (d.company_registration_number || '').trim();
                      const donorRunning = cumulativeById.get(d.id) ?? null;
                      const donorRow = byDonor.get((d.donor_name || '(anonymous)').trim() || '(anonymous)');
                      const isRepeat = donorRow && donorRow.count > 1 && donorRunning != null && donorRunning < donorRow.total;
                      return (
                        <details key={d.id} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)', padding: '6px 0' }}>
                          <summary style={{ cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap', fontSize: '15px' }}>
                            <span style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{dateText}</span>
                            <span style={{ fontWeight: 'bold' }}>{d.donor_name || '(anonymous)'}</span>
                            {d.donor_type && <span style={{ fontSize: '15px' }}>{d.donor_type}</span>}
                            {d.nature && <span style={{ fontSize: '15px' }}>· {d.nature}</span>}
                            <span style={{ marginLeft: 'auto', fontFamily: 'monospace', fontWeight: 'bold' }}>{fmtMoney(Number(d.amount) || 0)}</span>
                            {isRepeat && donorRunning != null && (
                              <span style={{ fontFamily: 'monospace', fontSize: '15px', whiteSpace: 'nowrap' }}>
                                ({fmtMoney(donorRunning)} cumulative)
                              </span>
                            )}
                          </summary>
                          <DonationDetail d={d} crn={crn} />
                        </details>
                      );
                    })}
                  </div>
                  {donations.length > 200 && <p style={{ padding: '6px 0', fontSize: '15px' }}>Showing first 200 of {donations.length}.</p>}
                </details>
              )}

              <p style={{ marginTop: '8px', fontSize: '15px', lineHeight: 1.55 }}>
                Cash and in kind combined: {fmtMoney(cashTotal)} cash, {fmtMoney(nonCashTotal)} in kind.
              </p>

              {/* The donors' Companies House records (owner, Cowork ENTRY 422, 20 Nov 2026): only in this tab's Sources fold,
                  one per company donor, never in the rows. The Electoral Commission's register of donations, where the
                  donations come from, is one entry there too (Cowork ENTRY 369 #8; ENTRY 412: one entry per dataset), in
                  place of a source link in each donation. A9 allows a fold on an MP profile inside .mp-donation-sources, as
                  for the biography's .mp-bio-sources. Nothing when there is neither. */}
              {(donorRows.some((r) => r.crn) || donations.some((d) => d.ec_ref)) && (
                <div className="mp-donation-sources">
                  <PageSources
                    marginTop="16px"
                    sources={[
                      donations.some((d) => d.ec_ref) && { label: 'Donations: the Electoral Commission\u2019s register of donations', href: EC_DONATIONS_SEARCH },
                      ...donorRows.filter((r) => r.crn).map((r) => ({
                        label: `Companies House record for ${r.name} (company ${companyNumberAsFiled(r.crn as string)})`,
                        href: companiesHouseUrl(r.crn as string),
                      })),
                    ]}
                  />
                </div>
              )}

            </>
          );
        })()}

        {active === 'diary' && (() => {
          // Ministerial diary — meetings + hospitality recorded by gov.uk
          // and published quarterly per department. Joined to this MP by
          // name on the server side. Cabinet meetings + departmental
          // engagements + Spads' arrangements all appear here.
          const meetings = ministerMeetings;
          const hospitality = ministerHospitality;
          const meetByOrg = new Map<string, { name: string; count: number; latest: string | null }>();
          for (const m of meetings) {
            const k = (m.organisation || '(unspecified)').trim();
            const ex = meetByOrg.get(k) ?? { name: k, count: 0, latest: null };
            ex.count += 1;
            if (m.meeting_date && (!ex.latest || m.meeting_date > ex.latest)) ex.latest = m.meeting_date;
            meetByOrg.set(k, ex);
          }
          const topOrgs = Array.from(meetByOrg.values()).sort((a, b) => b.count - a.count);

          const hospByDonor = new Map<string, { name: string; count: number; total: number; latest: string | null }>();
          let hospitalityCashTotal = 0;
          for (const h of hospitality) {
            const k = (h.donor || '(unspecified)').trim();
            const vNum = (() => {
              const m = String(h.value || '').match(/£\s*([\d,]+(?:\.\d{1,2})?)/);
              return m ? parseFloat(m[1].replace(/,/g, '')) : 0;
            })();
            const ex = hospByDonor.get(k) ?? { name: k, count: 0, total: 0, latest: null };
            ex.count += 1;
            ex.total += vNum;
            hospitalityCashTotal += vNum;
            if (h.hospitality_date && (!ex.latest || h.hospitality_date > ex.latest)) ex.latest = h.hospitality_date;
            hospByDonor.set(k, ex);
          }
          const topDonors = Array.from(hospByDonor.values()).sort((a, b) => b.total - a.total || b.count - a.count);

          return (
            <>
              <h2 style={sectionH2}>Ministerial diary</h2>
              <SectionUpdated date={lastUpdated.diary} />
              <p style={{ marginBottom: '16px', fontSize: '15px', lineHeight: 1.6 }}>
                Meetings and hospitality recorded by the relevant government department under the ministerial transparency regime. Published quarterly with a 2 to 3 month lag. Backbench engagements and constituency surgeries are not included.
              </p>

              {meetings.length > 0 && (
                <section style={{ marginBottom: '24px' }}>
                  <h3 style={sectionH3}>Meetings <span style={{ fontWeight: 'normal', fontSize: '15px' }}>({meetings.length.toLocaleString()})</span></h3>
                  <p style={{ fontSize: '15px', marginBottom: '8px' }}>Distinct organisations met: {topOrgs.length.toLocaleString()}.</p>
                  <details style={{ marginBottom: '8px' }}>
                    <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', fontSize: '15px', padding: '6px 0' }}>
                      Top organisations by meeting count
                    </summary>
                    {/* Long fold lists page at 25 on phones with JavaScript off (owner, 7 Nov 2026, PF1), as the register history does. */}
                    <NoJsPager id="diary-orgs" always count={Math.min(topOrgs.length, 50)} rows="> tbody > tr">
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginTop: '8px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(20,16,13,0.3)', textAlign: 'left' }}>
                          <th style={thStyle}>Organisation</th>
                          <th style={thStyle}>Meetings</th>
                          <th style={thStyle}>Last meeting</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topOrgs.slice(0, 50).map((o) => (
                          <tr key={o.name} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                            <td style={{ padding: '4px 4px' }}>{o.name}</td>
                            <td style={{ padding: '4px 4px', fontFamily: 'monospace' }}>{o.count}</td>
                            <td style={{ padding: '4px 4px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{o.latest ? shortMonthYear(o.latest) : null}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </NoJsPager>
                  </details>
                  <details>
                    <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', fontSize: '15px', padding: '6px 0' }}>
                      Every meeting chronologically
                    </summary>
                    <NoJsPager id="diary-meetings" always count={Math.min(meetings.length, 300)} rows="> li">
                    <ul style={{ listStyle: 'none', padding: 0, fontSize: '15px', lineHeight: 1.55 }}>
                      {meetings.slice(0, 300).map((m) => (
                        <li key={m.id} style={{ padding: '5px 0', borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                          {m.meeting_date && <><span style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{shortDayMonthYear(m.meeting_date)}</span>{' · '}</>}
                          {m.organisation || '(unspecified)'}
                          {m.purpose && <div style={{ fontSize: '15px', marginLeft: '8px' }}>{m.purpose}</div>}
                        </li>
                      ))}
                    </ul>
                    </NoJsPager>
                    {meetings.length > 300 && <p style={{ padding: '4px 0', fontSize: '15px' }}>Showing first 300 of {meetings.length}.</p>}
                  </details>
                </section>
              )}

              {hospitality.length > 0 && (
                <section style={{ marginBottom: '24px' }}>
                  <h3 style={sectionH3}>Hospitality received <span style={{ fontWeight: 'normal', fontSize: '15px' }}>({hospitality.length.toLocaleString()})</span></h3>
                  <p style={{ fontSize: '15px', marginBottom: '8px' }}>
                    Recorded value where stated: {fmtMoney(hospitalityCashTotal)} across {topDonors.length.toLocaleString()} distinct providers.
                  </p>
                  <details>
                    <summary style={{ cursor: 'pointer', fontFamily: 'var(--font-special-elite), monospace', fontWeight: 'bold', fontSize: '15px', padding: '6px 0' }}>
                      Hospitality by provider
                    </summary>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', marginTop: '8px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(20,16,13,0.3)', textAlign: 'left' }}>
                          <th style={thStyle}>Provider</th>
                          <th style={thStyle}>Items</th>
                          <th style={thStyle}>Last recorded</th>
                          <th style={{ ...thStyle, textAlign: 'right' }}>Recorded £</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topDonors.slice(0, 50).map((d) => (
                          <tr key={d.name} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                            <td style={{ padding: '4px 4px' }}>{d.name}</td>
                            <td style={{ padding: '4px 4px', fontFamily: 'monospace' }}>{d.count}</td>
                            <td style={{ padding: '4px 4px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{d.latest ? shortMonthYear(d.latest) : null}</td>
                            <td style={{ padding: '4px 4px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap' }}>{d.total > 0 ? fmtMoney(d.total) : null}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                </section>
              )}
            </>
          );
        })()}

        {active === 'expenses' && (() => {
          // Refused / repaid roll-up across this MP's entire detail set.
          // Powerful accountability signal that was previously invisible —
          // amount_not_paid + amount_repaid + reason_if_not_paid columns
          // are populated by IPSA but weren't surfaced anywhere.
          const claims = expenseClaims ?? [];
          const refused: ExpenseClaim[] = claims.filter((c) => Number(c.amount_not_paid) > 0);
          const repaid:  ExpenseClaim[] = claims.filter((c) => Number(c.amount_repaid) > 0);
          const refusedTotal = refused.reduce((s, c) => s + Number(c.amount_not_paid ?? 0), 0);
          const repaidTotal  = repaid.reduce((s, c) => s + Number(c.amount_repaid ?? 0), 0);
          return (
          <>
            <h2 style={sectionH2}>Expenses</h2>
            <SectionUpdated date={lastUpdated.expenses} />
            <p style={{ marginBottom: '8px', fontSize: '15px' }}>Annual IPSA totals with category breakdown. Click a year to drill into individual claims.</p>
            <p style={{ marginBottom: '16px', fontSize: '15px', lineHeight: 1.55 }}>
              The IPSA financial year runs 1 April to 31 March. Annual totals are published a few months after each year ends; individual claims are released quarterly with a two to three month lag, so the most recent months in any year are typically still filling in.
            </p>
            {expenseClaims === null && !expenseClaimsFailed && (
              <p style={{ marginBottom: '16px', fontSize: '15px' }}>Loading the individual claims…</p>
            )}
            {expenseClaimsFailed && (
              <p style={{ marginBottom: '16px', fontSize: '15px' }}>The individual claims could not be loaded. The yearly totals below are complete.</p>
            )}

            {(refused.length > 0 || repaid.length > 0) && (
              <section style={{ marginBottom: '24px', padding: '12px 14px', border: '1px solid rgba(20,16,13,0.25)', background: 'rgba(166,64,48,0.05)' }}>
                <h3 style={{ ...sectionH3, marginTop: 0, marginBottom: '8px' }}>Refused &amp; repaid</h3>
                <p style={{ fontSize: '15px', lineHeight: 1.55, marginBottom: '8px' }}>
                  {refused.length > 0 && (
                    <>
                      IPSA refused <strong>{fmtMoney(refusedTotal)}</strong> across {refused.length.toLocaleString()} claim{refused.length === 1 ? '' : 's'}.
                    </>
                  )}
                  {refused.length > 0 && repaid.length > 0 && ' '}
                  {repaid.length > 0 && (
                    <>
                      Amount this MP later repaid: <strong>{fmtMoney(repaidTotal)}</strong> across {repaid.length.toLocaleString()} claim{repaid.length === 1 ? '' : 's'}.
                    </>
                  )}
                </p>
                {refused.length > 0 && (
                  <details style={{ fontSize: '15px', marginTop: '6px' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Refused claims ({refused.length})</summary>
                    <ul style={{ listStyle: 'none', padding: '6px 0 0 0' }}>
                      {refused.slice(0, 50).map((c, i) => (
                        <li key={c.claim_number ?? `r-${i}`} style={{ padding: '4px 0', borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                          {c.claim_date && <><span style={{ fontFamily: 'monospace' }}>{new Date(c.claim_date).toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}</span>{' · '}</>}
                          {c.category || '?'}
                          {(c.short_description || c.cost_type) && <> · {c.short_description || c.cost_type}</>}
                          {', '}<strong>{fmtMoney(Number(c.amount_not_paid))}</strong>
                          {c.reason_if_not_paid && <span > · {c.reason_if_not_paid}</span>}
                        </li>
                      ))}
                    </ul>
                    {refused.length > 50 && <p style={{ padding: '4px 0' }}>Showing 50 of {refused.length}.</p>}
                  </details>
                )}
                {repaid.length > 0 && (
                  <details style={{ fontSize: '15px', marginTop: '6px' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Repaid claims ({repaid.length})</summary>
                    <ul style={{ listStyle: 'none', padding: '6px 0 0 0' }}>
                      {repaid.slice(0, 50).map((c, i) => (
                        <li key={c.claim_number ?? `p-${i}`} style={{ padding: '4px 0', borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                          {c.claim_date && <><span style={{ fontFamily: 'monospace' }}>{new Date(c.claim_date).toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}</span>{' · '}</>}
                          {c.category || '?'}
                          {(c.short_description || c.cost_type) && <> · {c.short_description || c.cost_type}</>}
                          {', repaid '}<strong>{fmtMoney(Number(c.amount_repaid))}</strong>
                        </li>
                      ))}
                    </ul>
                    {repaid.length > 50 && <p style={{ padding: '4px 0' }}>Showing 50 of {repaid.length}.</p>}
                  </details>
                )}
              </section>
            )}
            {/* Cell padding tightened (8px 6px → 4px 3px on the summary,
                4px 6px → 3px 3px on the drilldown) so all seven breakdown
                columns fit inside the folder content width without
                horizontal scroll. Numeric cells drop to 12px monospace. */}
            {/* Phones (report 47): the table scrolls sideways inside its box with the year column staying put, and a hint
                shows while columns are out of view (before, the whole table scrolled, year included, with no sign of the
                Travel and Total columns past the folder edge). */}
            <PhoneTable sticky={1}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', tableLayout: 'auto' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid rgba(20,16,13,0.4)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 3px' }}>Year</th>
                  {breakdownLabels.map((b) => (
                    <th key={b.key} style={{ padding: '6px 3px', fontSize: '15px', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{b.label}</th>
                  ))}
                  <th style={{ padding: '6px 3px', textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => {
                  const expanded = expandedYear === e.year;
                  const yearClaims = claimsByYear.get(e.year) || [];
                  const detailId = `expense-claims-${e.year}`;
                  const toggle = () => setExpandedYear(expanded ? null : e.year);
                  return (
                    <Fragment key={e.year}>
                      {/* The row still opens on a mouse click; the year is a real button for keyboard and screen reader
                          users (23 Oct 2026), and its own click does not bubble so the year does not toggle twice. */}
                      <tr
                        onClick={yearClaims.length > 0 ? toggle : undefined}
                        style={{ borderBottom: inkDivider, cursor: yearClaims.length > 0 ? 'pointer' : 'default' }}
                      >
                        <td style={{ padding: '4px 3px', fontWeight: 'bold' }}>
                          {yearClaims.length > 0 ? (
                            <button
                              type="button"
                              className="focus-ring"
                              aria-expanded={expanded}
                              aria-controls={detailId}
                              onClick={(ev) => { ev.stopPropagation(); toggle(); }}
                              style={{ background: 'none', border: 0, padding: 0, margin: 0, font: 'inherit', fontWeight: 'bold', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}
                            >
                              {fmtExpenseYear(e.year)}<span aria-hidden="true" style={{ color: '#7a1612', marginLeft: '8px' }}>{expanded ? '\u2212' : '+'}</span>
                              <span className="sr-only"> claims</span>
                            </button>
                          ) : fmtExpenseYear(e.year)}
                        </td>
                        {breakdownLabels.map((b) => (
                          <td key={b.key} style={{ padding: '4px 3px', fontFamily: 'monospace', fontSize: '15px', whiteSpace: 'nowrap' }}>{fmtMoney(Number(e[b.key]) || 0)}</td>
                        ))}
                        <td style={{ padding: '4px 3px', fontFamily: 'monospace', fontWeight: 'bold', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(Number(e.total_spend) || 0)}</td>
                      </tr>
                      {/* Always in the page when the year has claims, so aria-controls points at it; hidden and empty
                          until opened. */}
                      {yearClaims.length > 0 && (
                        <tr id={detailId} hidden={!expanded}>
                          {expanded && (
                          <td colSpan={breakdownLabels.length + 2} style={{ padding: '0 3px 8px', background: 'rgba(122,22,18,0.04)' }}>
                            <div style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '6px 0' }}>
                              {yearClaims.length} claims in {fmtExpenseYear(e.year)}
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '15px', tableLayout: 'auto' }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid rgba(20,16,13,0.3)', textAlign: 'left' }}>
                                  <th style={{ padding: '3px 3px' }}>Date</th>
                                  <th style={{ padding: '3px 3px' }}>Category</th>
                                  <th style={{ padding: '3px 3px' }}>Description</th>
                                  <th style={{ padding: '3px 3px' }}>Status</th>
                                  <th style={{ padding: '3px 3px', textAlign: 'right' }}>Claimed</th>
                                  <th style={{ padding: '3px 3px', textAlign: 'right' }}>Paid</th>
                                </tr>
                              </thead>
                              <tbody>
                                {yearClaims.slice(0, 200).map((c, i) => {
                                  const claimed = Number(c.amount_claimed ?? c.amount_paid) || 0;
                                  const paid = Number(c.amount_paid) || 0;
                                  const notPaid = Number(c.amount_not_paid) || 0;
                                  const repaid = Number(c.amount_repaid) || 0;
                                  // Compose description: short_description + cost_type when both exist,
                                  // plus travel route when the row is a travel claim.
                                  const route = (c.journey_from || c.journey_to)
                                    ? `${c.journey_from || '?'} → ${c.journey_to || '?'}${c.mileage ? ` (${Number(c.mileage).toLocaleString('en-GB')} mi)` : ''}`
                                    : null;
                                  const desc = [c.short_description, c.cost_type !== c.short_description ? c.cost_type : null, route]
                                    .filter(Boolean)
                                    .join(' · ') || '-';
                                  // Status colour: rejected/repaid get attention; paid stays neutral.
                                  const statusLabel = c.status || '-';
                                  const statusColor = notPaid > 0 ? '#a64030' : repaid > 0 ? '#7a4a16' : 'inherit';
                                  return (
                                    <tr key={c.claim_number ?? `${e.year}-${i}`} style={{ borderBottom: '1px dashed rgba(20,16,13,0.15)' }}>
                                      <td style={{ padding: '3px 3px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{c.claim_date ? new Date(c.claim_date).toLocaleDateString('en-GB', { timeZone: 'Europe/London' }) : '-'}</td>
                                      <td style={{ padding: '3px 3px' }}>{c.category || '-'}</td>
                                      <td style={{ padding: '3px 3px' }}>{desc}</td>
                                      <td style={{ padding: '3px 3px', color: statusColor }}>
                                        {statusLabel}
                                        {notPaid > 0 && <span style={{ display: 'block', fontSize: '15px' }}>refused {fmtMoney(notPaid)}{c.reason_if_not_paid ? ` · ${c.reason_if_not_paid}` : ''}</span>}
                                        {repaid > 0 && <span style={{ display: 'block', fontSize: '15px' }}>repaid {fmtMoney(repaid)}</span>}
                                      </td>
                                      <td style={{ padding: '3px 3px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(claimed)}</td>
                                      <td style={{ padding: '3px 3px', fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(paid)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            {yearClaims.length > 200 && (
                              <div style={{ padding: '6px 3px', fontSize: '15px' }}>Showing first 200 of {yearClaims.length} claims.</div>
                            )}
                          </td>
                          )}
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            </PhoneTable>
          </>
          );
        })()}
    </>
  );

  // The one line beside each fold's heading on phones, from figures already in the page; none where there is no count
  // to give without loading something.
  const countOf = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
  const latestExpenses = [...expenses].sort((a, b) => String(b.year).localeCompare(String(a.year)))[0];
  const questionTotal = writtenQuestions?.total ?? 0;
  // The phone sub-folds of Parliamentary activity (PF3): each part's name and count, from figures already in the page.
  const activityParts: Partial<Record<SectionId, { label: string; summary: string | null }>> = {
    house: { label: 'In the House', summary: contributions.length > 0 ? countOf(contributions.length, 'recent debate') : null },
    edms: { label: 'Early day motions', summary: edms && edms.startedCount + edms.signedCount > 0 ? countOf(edms.startedCount + edms.signedCount, 'motion') : null },
    petitions: { label: 'Petitions', summary: (() => {
      const ids = new Set([...(constituencyPetitions?.top.petitions ?? []).map((p) => p.id), ...(petitionsAnswer?.petitions ?? []).map((p) => p.petitionId)]);
      return ids.size ? countOf(ids.size, 'petition') : null;
    })() },
    bills: { label: 'Bills sponsored', summary: sponsoredBills.length > 0 ? countOf(sponsoredBills.length, 'bill') : null },
  };
  const foldSummary: Record<string, string | null> = {
    background: timeline.length > 0 ? countOf(timeline.length, 'entry', 'entries') : conductFindings.length > 0 ? countOf(conductFindings.length, 'standards finding') : 'career and education',
    contact: [contact?.phone && 'phone', contact?.email && 'email', contact?.website && 'website', contact?.twitter && 'social media', contact?.address_line1 && 'address'].filter(Boolean).join(', ') || null,
    voting: countOf(votingAll ?? totalVotes ?? votes.length, 'division'),
    activity: [questionTotal > 0 && countOf(questionTotal, 'written question'), contributions.length > 0 && countOf(contributions.length, 'recent debate'), edms && edms.startedCount + edms.signedCount > 0 && countOf(edms.startedCount + edms.signedCount, 'EDM'), sponsoredBills.length > 0 && countOf(sponsoredBills.length, 'bill')].filter(Boolean).join(', ') || null,
    interests: interests.length > 0 ? countOf(interests.length, 'entry', 'entries') : 'none current',
    roles: currentCommittees.length > 0
      ? countOf(currentCommittees.length, 'current committee')
      : countOf(governmentPosts.length + oppositionPosts.length + contests.length + (bio?.committee_memberships?.length ?? 0) + (bio?.representations?.length ?? 0) + (bio?.party_history?.length ?? 0) + formerCommittees.length + (spadAdvisers?.rows.length ?? 0), 'entry', 'entries'),
    earnings: earnings.ministerial_pending ? `${fmtMoney(earnings.base || 0)} MP salary` : `${fmtMoney((earnings.base || 0) + (earnings.ministerial || 0))} as an MP`,
    donations: declaredDonations.entryCount > 0 ? `${fmtMoney(declaredDonations.total)} on the current register` : 'none on the current register',
    diary: [ministerMeetings.length > 0 && countOf(ministerMeetings.length, 'meeting'), ministerHospitality.length > 0 && `${ministerHospitality.length.toLocaleString('en-GB')} hospitality`].filter(Boolean).join(', ') || null,
    expenses: latestExpenses?.total_spend != null ? `${fmtMoney(latestExpenses.total_spend)} in ${fmtExpenseYear(latestExpenses.year)}` : null,
  };


  // Cowork ENTRY 409 (owner, 20 Nov 2026): the Commissioner for Standards cases line, which sat in the header (from 768px) or
  // under it, is the side menu's 'Standards' item, right after Background: the menu has no conduct or standards item, and the
  // findings themselves are at the foot of Background. The same text and link, for an MP with any cases. Like Written
  // questions it is a link to another page, not a [data-section] tab. In the 768 to 1023px tab row only the line shows (no
  // 'Standards' label), so the row stays one item tall; on phones it is a row after the folds.
  // ENTRY 877 (owner, 30 Nov 2026, restored 3 Dec: "why has the standards sidebar link issue not been sorted"): in the sidebar
  // (from 1024px) the item is folded: a native <details>, closed by default, whose summary is the 'Standards' label; one click
  // opens it to show the cases line and its link. It works without JavaScript. The 768 to 1023px tab row keeps the plain link
  // (only the line, no label) and phones keep their row after the folds; the CSS below picks one or the other by width.
  const standardsItem = standards ? (
    <>
      <style>{`.mp-std-fold { display: none; } .mp-std-fold > summary { list-style: none; cursor: pointer; } .mp-std-fold > summary::-webkit-details-marker { display: none; } .mp-std-fold > summary .mp-std-mark::before { content: '+'; } .mp-std-fold[open] > summary .mp-std-mark::before { content: '\\2212'; } @media (min-width: 1024px) { .mp-std-fold { display: block; } .mp-sections-nav a.mp-std-link { display: none !important; } }`}</style>
      <details className="mp-std-fold">
        <summary className="og-sidenav-item focus-ring" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minHeight: '44px', boxSizing: 'border-box', padding: '12px 16px', borderLeft: '4px solid transparent', fontSize: '15px', fontFamily: 'inherit', color: '#14100d', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          <span>Standards</span><span className="mp-std-mark" aria-hidden="true" />
        </summary>
        <a href={standards.href} className="focus-ring" style={{ display: 'block', padding: '0 16px 12px 20px', fontSize: '15px', color: '#7a1612', textDecoration: 'underline', textUnderlineOffset: '3px' }}>{standards.text}</a>
      </details>
      <a href={standards.href} className="mp-std-link" style={{ display: 'block', textDecoration: 'none', color: '#14100d' }}>
        <span className="og-sidenav-item" style={{ display: 'block', padding: '12px 16px', borderLeft: '4px solid transparent', fontSize: '15px', fontFamily: 'inherit' }}>
          <span className="mp-std-label" style={{ display: 'block', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Standards</span>
          <span style={{ display: 'block', marginTop: '2px', color: '#7a1612', textDecoration: 'underline', textUnderlineOffset: '3px' }}>{standards.text}</span>
        </span>
      </a>
    </>
  ) : null;

  return (
    // ENTRY 157 (owner, 16 Nov 2026: the sidebar and text "start too high up the page"): the grid was pulled up 80px under the
    // name and photo; PROPOSAL, two versions for the owner: -64px (+16px) and -48px (+32px), the same at every width.
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-px mp-sections-grid" style={{ marginTop: MP_GRID_TOP }}>
      {/* MP2g (9 Nov 2026): the four headline figure cards that showed under the photo on phones are gone; the same
          figures are in the folder titles below. They never showed from 640px up. */}
      {/* Hold the content pane at a uniform height across tabs on desktop, so
          switching between short tabs (Contact, Expenses, Before Politics) and
          taller ones doesn't change the page height — which reflowed the
          centred folder and jogged the scroll position. Tabs with genuinely
          long tables (voting, donations) still grow past this. */}
      <style>{`
        @media (min-width: 1024px){ .mp-sections-content{ min-height: 82vh } }
        /* Tabs with JavaScript off, from 640px (owner, 8 Nov 2026, TB1; backlog item 25): each sidebar item is a link to its
           #section-<id>. A section that is the address's target is shown, and while one is (or holds the target, as with
           #register-history or a pager screen), the open tab gives way to it. With JavaScript on the tabs work as before. */
        @media ${wideFrom(768)} {
          html:not(.og-js) .mp-sections-content .pf-off:target { display: block !important; }
          html:not(.og-js) .mp-sections-content:has(.pf-off:target, .pf-off :target) :is(.pf-sec, .pf-sub):not(.pf-off):not(:target):not(:has(:target)) { display: none !important; }
        }
        /* And the sidebar follows (TB2): the item of the tab that is (or holds) the target has the active style, and the
           default tab's item gives it up. Side bar from 1024px, underline in the 640 to 1023px row, as the tabs show
           them with JavaScript on. */
        @media (min-width: 1024px){
          html:not(.og-js) .mp-sections-grid:has(.pf-off:target, .pf-off :target) .mp-sections-nav a[data-active="true"] > span { border-left-color: transparent !important; background: transparent !important; box-shadow: none !important; font-weight: normal !important; }
          ${sections.map((s) => `html:not(.og-js) .mp-sections-grid:has(#section-${s.id}:target, #section-${s.id} :target) .mp-sections-nav a[data-section="${s.id}"] > span { border-left-color: #7a1612 !important; background: rgba(122,22,18,0.08) !important; box-shadow: inset 1px 0 2px rgba(0,0,0,0.05) !important; font-weight: bold !important; }`).join('\n          ')}
        }
        @media ${wideFrom(768).split(', ').map((q) => `${q} and (max-width: 1023px)`).join(', ')}{
          html:not(.og-js) .mp-sections-grid:has(.pf-off:target, .pf-off :target) .mp-sections-nav a[data-active="true"] > span { border-bottom-color: transparent !important; background: transparent !important; font-weight: normal !important; }
          ${sections.map((s) => `html:not(.og-js) .mp-sections-grid:has(#section-${s.id}:target, #section-${s.id} :target) .mp-sections-nav a[data-section="${s.id}"] > span { border-bottom-color: #7a1612 !important; background: rgba(122,22,18,0.08) !important; font-weight: bold !important; }`).join('\n          ')}
        }
        @media (max-width: 1023px){
          /* Inside the folder (T1-MPH, Cowork 11 Nov 2026): the desktop sidebar's -13% pull to the left put the row past the
             folder's left edge from 768 to 1023px. */
          .mp-sections-grid > aside { margin-left: 0 !important; }
          .mp-sections-nav { flex-direction: row !important; overflow-x: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; margin-right: 0 !important; padding: 4px 0 0 !important; gap: 2px !important; border-bottom: 1px solid rgba(20,16,13,0.2); }
          .mp-sections-nav::-webkit-scrollbar { display: none; }
          .mp-sections-nav.more-right { -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 40px), transparent); }
          .mp-sections-nav button, .mp-sections-nav a[data-section] > span { white-space: nowrap; flex: 0 0 auto; transform: none !important; border-left: none !important; border-bottom: 3px solid transparent !important; box-shadow: none !important; padding: 10px 12px !important; font-size: 15px !important; }
          .mp-sections-nav a[data-section] { flex: 0 0 auto; }
          .mp-sections-nav a.mp-std-link { flex: 0 0 auto; }
          .mp-sections-nav a.mp-std-link > span { padding: 10px 12px !important; white-space: nowrap; }
          .mp-sections-nav .mp-std-label { display: none !important; }
          .mp-sections-nav button[data-active="true"], .mp-sections-nav a[data-section][data-active="true"] > span { border-bottom-color: #7a1612 !important; }
          .mp-sections-content { padding: 20px 2px !important; }
          /* The tabs wrap onto two or three lines rather than scroll sideways with the last label cut off (ENTRY 135 L8). */
          .mp-sections-nav { flex-wrap: wrap !important; overflow-x: visible !important; -webkit-mask-image: none !important; mask-image: none !important; }
        }
        /* From 1024px (T1-SIDE, owner decision 12 Nov 2026, reversing UX4h of 10 Nov): the section list is a sidebar beside
           the sections again, compact so it is short (one line per item, small gaps, Follow at the foot) and kept in view
           while the page scrolls (jsSticky, as the tilted folder stops CSS sticky). The open item is marked on the left. */
        @media (min-width: 1024px){
          /* ENTRY 158 (owner, 16 Nov 2026): the padding and spacing are the shared sidebar style (globals.css .og-sidenav), as
             the departments sidebar; the compact 4px padding, no gap and 7px 8px items are gone. */
          .mp-sections-nav { margin-right: 12px !important; }
          /* Long labels wrap inside the 144px item ("Written questions (N)", "Early day motions": Cowork ENTRY 182 item 4, T2 13:12), 44px at least. */
          .mp-sections-nav a[data-section] > span, .mp-sections-nav a.mp-wq-link > span, .mp-sections-nav a.mp-std-link > span { white-space: normal !important; letter-spacing: 0 !important; min-height: 44px; box-sizing: border-box; }
          .mp-sections-content { padding-top: 10px !important; }
          .mp-sections-content .pf-sub > h2 { margin-bottom: 10px !important; }
        }
        @media ${phoneUpTo(479)} { .mp-sections-nav [data-section] { display: none !important; } }
        @media ${phoneUpTo(767.98)} {
          .mp-sections-nav [data-section] { display: none !important; }
          .mp-sections-nav { border-bottom: none !important; }
          /* T1-MPCLEAN (Cowork, 12 Nov 2026): with Follow this MP gone the section list holds nothing on phones, so it and
             the column's top padding go, and "Show all sections" sits the name block's own 12px below it. */
          .mp-sections-grid > aside { display: none !important; }
          .mp-sections-content { padding-top: 0 !important; }
        }
        .mp-col-inline { display: none; }
        @media ${phoneUpTo(767.98)} { .mp-vote-title, .mp-vote-title > a { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; } }
        @container (max-width: 560px) { .mp-col-wide { display: none !important; } .mp-col-inline { display: block; margin-top: 4px; font-size: 15px; font-family: monospace; } }
      `}</style>
      <aside className="lg:col-span-1" style={{ marginLeft: '-13%' }}>
        <div
          ref={stickyRef}
          className={jsSticky ? undefined : 'lg:sticky lg:top-16'}
          style={jsSticky ? { transform: `translateY(${stickyOffset}px)`, willChange: 'transform' } : undefined}
        >
          <nav
            ref={sectionNavRef}
            aria-label="MP profile sections"
            className={`mp-sections-nav og-sidenav${navMoreRight ? ' more-right' : ''}`}
            style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '8px 8px 8px', marginRight: '24px' }}
          >
            {sections.map((s) => {
              const isActive = active === s.id;
              return (
                // A link to the section, so the tab opens with JavaScript off (TB1); with JavaScript on a plain click is
                // still handled here (a click with a modifier key opens the address in a new tab or window).
                <Fragment key={s.id}>
                <a
                  href={`#section-${s.id}`}
                  data-section={s.id}
                  data-active={isActive ? 'true' : 'false'}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    select(s.id);
                  }}
                  style={{ display: 'block', textDecoration: 'none', color: '#14100d' }}
                >
                  {/* The tab's look is on this span: the site's link rule (opengov-shell.css) takes any rotation off a
                      link, so the span carries the tab's styles, its slight tilt included, exactly as the button did. */}
                  <span
                    className="og-sidenav-item"
                    style={{
                      display: 'block',
                      padding: '12px 16px',
                      border: 'none',
                      borderLeft: isActive ? '4px solid #7a1612' : '4px solid transparent',
                      background: isActive ? 'rgba(122,22,18,0.08)' : 'transparent',
                      boxShadow: isActive ? 'inset 1px 0 2px rgba(0,0,0,0.05)' : 'none',
                      fontWeight: isActive ? 'bold' : 'normal',
                      fontSize: '15px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: '#14100d',
                      fontFamily: 'inherit',
                      transform: `rotate(${s.rotate})`,
                      textAlign: 'left',
                      cursor: 'pointer',
                      // As a button had: the page's text may break anywhere, a button's label never did.
                      overflowWrap: 'normal',
                    }}
                  >
                    {s.label}
                  </span>
                </a>
                {s.id === 'career' && standardsItem}
                </Fragment>
              );
            })}
            {!sections.some((s) => s.id === 'career') && standardsItem}
            {/* ENTRY 159: written questions are a page of their own, so this item is a link to it, not a section. It is not a
                [data-section] item, so it also shows where the phone hides the section tabs. */}
            {questionTotal > 0 && (
              <a href={`/mps/${memberId}/questions`} className="mp-wq-link" style={{ display: 'block', textDecoration: 'none', color: '#14100d' }}>
                <span className="og-sidenav-item" style={{ display: 'block', padding: '12px 16px', borderLeft: '4px solid transparent', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: 'inherit', }}>
                  Written questions ({questionTotal.toLocaleString('en-GB')})
                </span>
              </a>
            )}
          </nav>
        </div>
      </aside>

      {/* The main action (UX3a, A6; UX3i, 10 Nov 2026): this column, shown at every width: the sections (the voting record
          first). On phones it opens with the reports that mention the MP (below). */}
      <div data-main-action className="lg:col-span-3 p-6 sm:p-8 mp-sections-content" style={{ color: '#14100d', fontFamily: 'var(--font-special-elite), monospace', containerType: 'inline-size' }}>
        {/* Under 640px (owner, 4 Nov 2026): every section folds away under "On this page", as the GOV.UK accordion does, in
            PHONE_FOLDS order; wider screens keep the tabs. Both are in the HTML and the stylesheets pick one by screen
            width, so nothing changes once the page script runs: each section is rendered once, and from 640px every
            section but the open tab's is hidden. A fold holding several sections keeps each in a box of its own, with
            its own address, heading and loading. */}
        <PhoneFolds
          showContents={false}
          phoneMax={PHONE_MAX}
          // The label names the biography only when this MP's is shown (owner, 4 Nov 2026).
          folds={PHONE_FOLDS.map((f) => ({ ...f, label: f.id === 'background' && !has.bio ? 'Background' : f.label, sections: f.sections.filter((id) => has[id]) })).filter((f) => f.sections.length > 0).map((f) => ({
            id: f.id,
            label: f.label,
            summary: foldSummary[f.id],
            hiddenWide: !f.sections.includes(active),
            node: f.sections.length === 1 && f.sections[0] === f.id
              ? renderSection(f.sections[0])
              : f.sections.map((id) => (
                <div key={id} id={`section-${id}`} className={`pf-sub${id !== active ? ' pf-off' : ''}`} data-section-block={id}>
                  {/* Parliamentary activity's parts fold separately on phones (owner, 7 Nov 2026, PF3), so opening one never shows
                      all four at once; nothing changes from 640px up. */}
                  {f.id === 'activity' && activityParts[id]
                    ? <SubFold label={activityParts[id]!.label} summary={activityParts[id]!.summary}>{renderSection(id)}</SubFold>
                    : renderSection(id)}
                </div>
              )),
          }))}
        />
        {/* ENTRY 159 on phones (under 768px the sidebar is hidden and the sections fold): the written questions page as a
            row after the folds, in place of the questions block the "In the House" section had. */}
        {questionTotal > 0 && (
          <>
            <style>{`.mp-wq-phone { display: none; } @media ${phoneUpTo(PHONE_MAX)} { .mp-wq-phone { display: flex; align-items: center; min-height: 48px; padding: 8px 0; border-bottom: 1px solid rgba(20,16,13,0.2); font-family: var(--font-special-elite), monospace; font-size: 16px; font-weight: bold; color: #14100d; text-decoration: none; } }`}</style>
            <a href={`/mps/${memberId}/questions`} className="mp-wq-phone">Written questions ({questionTotal.toLocaleString('en-GB')}) →</a>
          </>
        )}
        {/* Cowork ENTRY 409 on phones (under 768px the side menu is hidden): the side menu's 'Standards' item as a row after
            the folds and Written questions, the same text and link. */}
        {standards && (
          <>
            <style>{`.mp-std-phone { display: none; } @media ${phoneUpTo(PHONE_MAX)} { .mp-std-phone { display: flex; flex-direction: column; justify-content: center; min-height: 48px; padding: 8px 0; border-bottom: 1px solid rgba(20,16,13,0.2); font-family: var(--font-special-elite), monospace; font-size: 16px; color: #14100d; text-decoration: none; } .mp-std-phone > span:first-child { font-weight: bold; } .mp-std-phone > span + span { color: #7a1612; text-decoration: underline; text-underline-offset: 3px; } }`}</style>
            <a href={standards.href} className="mp-std-phone"><span>Standards</span><span>{standards.text}</span></a>
          </>
        )}
      </div>
    </div>
  );
}

// "Reports mentioning this MP" (23 Oct 2026): from the editorial registry at build time, below the biography.
// Nothing at all when the MP has none.
// The list itself, shared with the full list at /mps/<id>/reports so both read the same.
export function MpReportList({ items }: { items: MpReports['items'] }) {
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '15px', lineHeight: 1.55 }}>
      {items.map((r) => (
        <li key={r.href} style={{ padding: '10px 0', borderBottom: inkDivider }}>
          <Link href={r.href} style={{ ...inkLink, fontWeight: 'bold' }}>{r.headline}</Link>
          <div style={{ fontFamily: 'monospace', fontSize: '15px', margin: '2px 0 4px' }}>{r.date} · {r.readingLabel}</div>
          {r.summary && <p style={{ margin: 0 }}>{r.summary}</p>}
        </li>
      ))}
    </ul>
  );
}

// MP2c (9 Nov 2026), before FirstThenAll followed the list rule (ENTRY 182): a list showed its first five; on phones the rest waited in a closed
// fold, "Show all <N>" (SubFold: a native <details> under 640px, shown as before from 640px up). wrap draws the items
// in their list (the same <ul> as before, or none).
// A list on the MP page (the Background timeline's phases, Roles, ...) follows the owner's list rule at every width
// (DECISIONS 15 and 16 Nov 2026; Cowork ENTRY 182 item 5, T2's mp-768-heights.md): it opens with 3, "Show N more" adds 10,
// with "Show fewer" (LIST_FOLD). Every item is in the HTML; without JavaScript, steps too (below). It showed 5 and then
// the rest in a fold that opened only under 768px, so ten MP pages ran past 3,000px at 768.
// Phones and tablets (owner standing rule, Cowork ENTRY 539 and 542 item 7, 23 Nov 2026): the shared ShowAll in place of
// PhoneMore, so the list steps with JavaScript off too (PhoneMore showed the whole list without it), by height: itemPx is a
// typical item's height at 375 (an APPG with its funders is about 480px). The items are the list's children when wrap
// draws a <ul> or <ol> (committees, posts, party history, APPGs), else the div's own (T2, 17 Nov 2026, ENTRY 210).
function FirstThenAll({ items, wrap, itemPx = 80 }: { items: React.ReactNode[]; wrap: (kids: React.ReactNode[]) => React.ReactNode; itemPx?: number }) {
  const id = `ftl-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (items.length <= 3) return <>{wrap(items)}</>;
  const drawn = wrap(items);
  const ownList = isValidElement(drawn) && (drawn.type === 'ul' || drawn.type === 'ol');
  return (
    <ShowAll id={id} count={items.length} rows="> *" first={3} rowPx={items.map(() => itemPx)}>
      {ownList ? (drawn as React.ReactElement<{ className?: string }>) : <div>{drawn}</div>}
    </ShowAll>
  );
}

// Votes in view in the opened Voting record folder on phones (MP2b); the rest behind a fold. MP2b-2 (9 Nov 2026): with
// each title clamped to 2 lines, 10 votes still opened the folder past +1,200px at 375px (+1,382 to +1,437 on /mps/1427,
// 1446, 4820, 163 and 400), so the largest number that fits on the worst of them, the same on every profile.
const RECENT_VOTES = 7;
function ActivityTile({ label, value, sub, href, hrefLabel, external }: { label: string; value: string; sub: string; href?: string; hrefLabel?: string; external?: boolean }) {
  return (
    <div style={{ border: "1px solid rgba(20,16,13,0.25)", padding: "10px 12px", background: "rgba(255,255,255,0.04)", display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontSize: "15px", textTransform: "uppercase", letterSpacing: "0.18em", marginBottom: "4px" }}>{label}</div>
        <div style={{ fontFamily: "var(--font-special-elite), monospace", fontSize: "22px", fontWeight: "bold", color: "#14100d" }}>{value}</div>
        <div style={{ fontSize: "15px", marginTop: "4px", lineHeight: 1.3 }}>{sub}</div>
      </div>
      {href && (
        <div style={{ marginTop: '8px', fontSize: '15px' }}>
          {external ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#7a1612', textDecoration: 'underline', fontFamily: 'var(--font-special-elite), monospace' }}
            >
              {hrefLabel || 'View'} &rarr;
            </a>
          ) : (
            <Link href={href} style={{ color: '#7a1612', textDecoration: 'underline', fontFamily: 'var(--font-special-elite), monospace' }}>
              {hrefLabel || 'View'} &rarr;
            </Link>
          )}
        </div>
      )}
    </div>
  );
}


function DonationDetail({ d, crn }: { d: Donation; crn: string }) {
  const fmt = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
  const fmtBool = (v: boolean | null | undefined) => (v === true ? 'Yes' : v === false ? 'No' : null);
  const fmtMoneyOpt = (v: number | string | null | undefined) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? '£' + n.toLocaleString('en-GB') : null;
  };
  const fmtDate = (v: string | null | undefined) => (v ? shortDayMonthYear(v) : null);
  const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (value === null ? null : (
    <>
      <dt style={{ fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '2px 8px 2px 0' }}>{label}</dt>
      <dd style={{ fontSize: '15px', margin: 0, padding: '2px 0', wordBreak: 'break-word' }}>{value}</dd>
    </>
  ));
  const trustUsed = !!(d.trust_name || d.trust_creator_name || d.trust_creator_status || d.trust_created_date);
  // Label column at most 45% wide (T1-NOCODE round 2, 13 Nov 2026): at 375 the longest label left the values about 17px.
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: 'fit-content(45%) minmax(0, 1fr)', gap: '2px 16px', margin: '8px 0 4px 8px', padding: '8px 12px', background: 'rgba(20,16,13,0.04)', border: '1px solid rgba(20,16,13,0.1)' }}>
      <Row label="Accepted" value={fmtDate(d.accepted_date)} />
      <Row label="Received" value={fmtDate(d.received_date)} />
      <Row label="Reported to the Electoral Commission" value={fmtDate(d.reported_date)} />
      {d.published_date && <Row label="Published" value={fmtDate(d.published_date)} />}
      {d.dealt_with_date && <Row label="Dealt with" value={fmtDate(d.dealt_with_date)} />}
      <Row label="Amount" value={fmtMoney(Number(d.amount) || 0)} />
      {Number(d.cash_value) > 0 && <Row label="Cash value" value={fmtMoneyOpt(d.cash_value)} />}
      {Number(d.non_cash_value) > 0 && <Row label="Value in kind" value={fmtMoneyOpt(d.non_cash_value)} />}
      <Row label="Manner" value={fmt(d.manner_in_which_made)} />
      <Row label="Nature" value={fmt(d.nature)} />
      <Row label="Donation type" value={fmt(d.donor_type)} />
      <Row label="Donor status" value={fmt(d.donor_status)} />
      {/* The number as plain text; the record is in the donations tab's Sources fold (Cowork ENTRY 422). */}
      {crn && <Row label="Company number" value={crn} />}
      {(d.addr_line1 || d.addr_town || d.addr_postcode || d.addr_country) && (
        <Row
          label="Donor address"
          value={[d.addr_line1, d.addr_town, d.addr_postcode, d.addr_country].filter(Boolean).join(', ')}
        />
      )}
      {d.position_standing_for && <Row label="Position sought" value={d.position_standing_for} />}
      {d.purpose_of_visit && <Row label="Purpose of visit" value={d.purpose_of_visit} />}
      {d.campaigning_name && <Row label="Campaigning name" value={d.campaigning_name} />}
      {d.accounting_unit_name && <Row label="Accounting unit" value={d.accounting_unit_name} />}
      {d.donation_action && <Row label="EC decision" value={d.donation_action} />}
      {(d.reporting_period_name || d.reporting_period_type) && (
        <Row label="Reporting period" value={[d.reporting_period_name, d.reporting_period_type].filter(Boolean).join(' · ')} />
      )}
      {d.is_reported_pre_poll === true && <Row label="Campaign period" value="Yes, declared during an election campaign window" />}
      {d.is_aggregation === true && <Row label="Aggregation" value="Yes, sum of multiple smaller donations" />}
      {d.is_bequest === true && <Row label="Bequest" value="Yes, from a deceased estate" />}
      {d.is_sponsorship === true && <Row label="Sponsorship" value="Yes, sponsorship arrangement" />}
      {d.is_anonymous === true && <Row label="Anonymous" value="Yes" />}
      {d.is_irish_source === true && <Row label="Irish source" value="Yes, donation from a Northern Ireland source under the Irish regime" />}
      {trustUsed && (
        <>
          <Row label="Paid via trust" value="Yes" />
          {d.trust_name && <Row label="Trust name" value={d.trust_name} />}
          {d.trust_creator_name && <Row label="Trust creator" value={d.trust_creator_name} />}
          {d.trust_creator_status && <Row label="Creator status" value={d.trust_creator_status} />}
          {d.trust_created_date && <Row label="Trust created" value={fmtDate(d.trust_created_date)} />}
        </>
      )}
      {d.returned_date && <Row label="Returned to donor" value={fmtDate(d.returned_date)} />}
      {d.impermissibility_reason && <Row label="Impermissibility" value={d.impermissibility_reason} />}
      {d.attempted_concealment === true && <Row label="Concealment attempted" value="Yes" />}
      {d.concealment_details && <Row label="Concealment details" value={d.concealment_details} />}
      {d.explanatory_notes && <Row label="EC notes" value={d.explanatory_notes} />}
      {/* No reference and no source row (T1-NOCODE, 13 Nov 2026; Cowork ENTRY 369 #8, owner approved in ENTRY 429): the
          Electoral Commission's register is in the donations tab's Sources fold, not in the page text. */}
      <Row label="Concealment flag" value={fmtBool(d.attempted_concealment)} />
    </dl>
  );
}
