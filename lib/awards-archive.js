const eligibility = 'Eligibility criteria';
const process = 'Nomination process';
const education = 'Recognizes an educational activity that measurably improves participants’ knowledge and advances technology for humanity.';
const activityCriteria = [
  'The activity must demonstrate clear educational value.',
  'The activity must have taken place on or after 1 January 2025.'
];
const activityNominations = [
  'Each chapter may nominate up to two activities. Duplicate nominations for the same activity result in disqualification.',
  'Events run by the Section or Society chapter and hosted by the student branch chapter are ineligible.'
];

export const awards = [
  ['beacon-of-knowledge', 'EdSoc Beacon of Knowledge Award', education, [
    [eligibility, ['The activity must be run by an IEEE Education Society student branch chapter within IEEE Kerala Section.', ...activityCriteria]],
    [process, ['The EdSoc student branch chapter chair, vice chair, or secretary must submit the nomination.', ...activityNominations]]
  ]],
  ['educational-activity-general', 'Best Educational Activity General Award', education, [
    [eligibility, ['The activity must be run by an IEEE student branch or a non-EdSoc student branch chapter in IEEE Kerala Section.', ...activityCriteria]],
    [process, ['The IEEE student branch chair, vice chair, or secretary must submit the nomination.', ...activityNominations]]
  ]],
  ['student-volunteer', 'Outstanding Student Volunteer Award', 'Recognizes students whose volunteering has helped IEEE and the IEEE Education Society Kerala Chapter grow.', [
    [eligibility, ['Be enrolled in an undergraduate or graduate programme when applying.', 'Hold active IEEE Education Society membership for at least three months before the deadline.', 'Contribute significantly through activities such as organising events, growing membership, or promoting the Society’s work.', 'Attend an institution within IEEE Kerala Section.']]
  ]],
  ['student-branch-chapter', 'Outstanding Student Branch Chapter Award', 'Recognizes an IEEE Education Society student branch chapter that has made a significant contribution to students and the Society.', [
    [eligibility, ['Be active for at least three months before the deadline.', 'Have held at least two events in 2025.', 'Be within IEEE Kerala Section.']],
    [process, ['The chapter chair, vice chair, or secretary must submit the nomination.']]
  ]],
  ['young-professional', 'Outstanding Young Professional Award', 'Honours early-career professionals making significant contributions in academia or industry.', [
    [eligibility, ['Have earned a first post-secondary degree within the past 15 years or opted into IEEE Young Professionals membership.', 'Hold active IEEE Education Society membership for at least six months before the deadline.', 'Be affiliated with an institution in IEEE Kerala Section.']],
    ['Academia', ['Show substantial educational accomplishments, for example as a doctoral student, postdoctoral researcher, or faculty member. Contributions related to EdSoc’s work take priority.']],
    ['Industry', ['Show significant educational innovation through research, frameworks, products, or standards.']]
  ]],
  ['professional-member', 'Outstanding Professional Member Award', 'Recognizes IEEE Professional Members outside the Young Professionals category who have led and contributed substantially to chapter activities.', [
    [eligibility, ['Hold active IEEE Education Society membership for at least six months before the deadline.']]
  ]]
].map(([slug, title, description, groups]) => ({
  slug, title, description,
  groups: groups.map(([heading, points]) => ({ heading, points })),
  nominationEnabled: false,
  nominationLabel: 'Nominations closed',
  nominationUrl: ''
}));

const winners = [
  [2024, 'Dr N. P. Subheesh', 'Outstanding Professional Volunteer Award'],
  [2024, 'Vyasan J', 'Outstanding Young Professional Award'],
  [2024, 'Diya Jose', 'Outstanding Young Professional Award · Special Mention'],
  [2024, 'Anjal P. Dijo', 'Outstanding Student Volunteer Award'],
  [2024, 'Linda Mary Zacharia', 'Outstanding Student Volunteer Award'],
  [2024, 'Anantha Krishnan K. P.', 'Outstanding Student Volunteer Award · Special Mention'],
  [2024, 'Alan Thomas Johnson', 'Outstanding Student Volunteer Award · Special Mention'],
  [2024, 'IEEE EdSoc SBC, TKM College of Engineering', 'Beacon of Knowledge Award', 'For the event Forte Unroll'],
  [2024, 'IEEE EdSoc SBC, Sahrdaya College of Engineering and Technology', 'Outstanding Student Branch Chapter Award', 'Joint winner'],
  [2024, 'IEEE EdSoc SBC, NIT Calicut', 'Outstanding Student Branch Chapter Award', 'Joint winner'],
  [2024, 'Yohan J. Cherian', 'Best Intern of the Year'],
  [2023, 'Aswin A, Abhina MP and Vedasree M', 'Best Ambassadors'],
  [2023, 'Dr Bindu G. R.', 'Outstanding Professional Volunteer Award'],
  [2023, 'Akshay R. S. and Yadhukrishna K', 'Outstanding Student Volunteer Award'],
  [2023, 'Sajin Sachidanandan', 'Outstanding Young Professional Award'],
  [2023, 'IEEE EdSoc SBC, NSS College of Engineering, Palakkad', 'Outstanding Student Branch Chapter Award'],
  [2023, 'IEEE EdSoc SBC, NSS College of Engineering, Palakkad', 'Outstanding Educational Activity Award', 'For the event ELEVATE'],
  [2022, 'IEEE EdSoc SBC, NSS College of Engineering, Palakkad', 'Outstanding Educational Activity Award', 'For the MEP Workshop'],
  [2022, 'Ayisha E. A.', 'Outstanding Student Volunteer Award'],
  [2022, 'Harigovind M', 'Outstanding Young Professional Award', 'TCS · Joint winner'],
  [2022, 'Sarath S', 'Outstanding Young Professional Award', 'Accenture · Joint winner']
];

export const awardWinners = winners.map(([year, title, award, description = ''], index) => ({
  slug: 'archive-winner-' + (index + 1), year, title: title || award, award: title ? award : '', description,
  image: '/images/award-winner-' + String(index + 1).padStart(2, '0') + '.webp',
  alt: [title, award, year].filter(Boolean).join(', ')
}));
