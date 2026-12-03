const uploads = 'https://r10.ieee.org/kerala-es/wp-content/uploads/sites/108/';

export const papers = [
  {
    slug: 'augmented-reality-circuit-verification',
    title: 'Enhancing Electronics Education through Augmented Reality and Automated Circuit Verification: A Comprehensive Workflow Design',
    authors: ['Aswin A', 'S M Anzar', 'N P Subheesh', 'Aby John'],
    abstract: 'The authors propose a lab workflow that combines augmented reality with automated checks of electronics circuits. Students can use virtual overlays while assembling physical components and receive feedback as they work. The workflow supports both project work and assessment, giving students opportunities to diagnose and revise their designs.',
    year: 2024,
    pdf: uploads + 'Enhancing_Electronics_Education_through_Augmented_Reality_and_Automated_Circuit_Verification_A_Comprehensive_Workflow_Design.pdf'
  },
  {
    slug: 'engineering-students-project-based-learning',
    title: 'Engineering Students’ Attitudes and Perceptions towards Project-Based Learning: A Study from Kerala, Southern India',
    authors: ['Akshay R S', 'Alviya Sunny', 'Saranya V S', 'Dr Aby John', 'Dr N P Subheesh', 'Dr S M Anzar'],
    abstract: 'A survey of 136 engineering students across Kerala found broad support for project-based learning, but only 11% believed their campus was equipped to support it. The authors recommend introducing the approach in stages and investing in faculty training and campus facilities.',
    year: 2024,
    pdf: uploads + 'Engineering_Students_Attitudes_and_Perceptions_towards_Project_Based_Learning_A_Study_from_Kerala_Southern_India.pdf'
  },
  {
    slug: 'engineering-educators-project-based-learning',
    title: 'Engineering Educators’ Adoption and implementation of Project-Based Learning: Experiences from a South Indian University',
    authors: ['Anjal P Dijo', 'Anantha Krishnan K. P.', 'N. P. Subheesh', 'Aby John', 'S M Anzar', 'Sajin Sachidananthan'],
    abstract: 'This study surveys engineering educators associated with APJ Abdul Kalam Technological University in Kerala. More than nine in ten respondents rated project-based learning effective or highly effective. The paper examines what encourages faculty to adopt the approach and how barriers such as limited time affect implementation.',
    year: 2024,
    pdf: uploads + 'Engineering_Educators_Adoption_and_implementation_of_Project-Based_Learning_Experiences_from_a_South_Indian_University.pdf'
  },
  {
    slug: 'gender-differences-in-engineering-perceptions',
    title: 'Gender Differences in School Students’ Perceptions Towards Engineering: A Case Study From Rural South India',
    authors: ['N P Subheesh', 'Ayisha E A', 'Akash Vijay', 'Sarath S', 'Akshay R S', 'Yadhukrishna K'],
    abstract: 'Using responses from 220 students in Kerala’s R-STEP programme, the authors examine how interest in engineering differs by gender. Interest was reported by 62.5% of female students and 86% of male students. The paper discusses how outreach can address the gap.',
    year: 2023,
    pdf: uploads + 'Gender_Differences_in_School_Students_Perceptions_Towards_Engineering_A_Case_Study_From_Rural_South_India.pdf'
  },
  {
    slug: 'rural-students-engineering-perceptions',
    title: 'Rural School Students’ Attitudes and Perceptions toward the Engineering Education and the Engineering Profession',
    authors: ['N P Subheesh', 'Ayisha E A', 'Akash Vijay', 'Sarath S', 'Parvathy I'],
    abstract: 'The authors surveyed 225 rural school students who took part in Kerala’s R-STEP programme. Sixty percent aspired to engineering careers, and 80% valued practical learning. The survey also revealed uncertainty about the role of mathematics and informed recommendations for school outreach.',
    year: 2022,
    pdf: uploads + 'Rural_School_Students_Attitudes_and_Perceptions_toward_the_Engineering_Education_and_the_Engineering_Profession.pdf'
  },
  {
    slug: 'steam-for-social-good-makeathon',
    title: 'An explorative case study on effects of a makeathon for SDGs on middle school students learning and democratic empowerment',
    authors: ['Gayathri Manikutty', 'Ayisha E A', 'Pranav Prabha', 'Mahesh S Unnithan', 'Sreejith Sasidharan'],
    abstract: 'The STEAM for Social Good Makeathon trained middle school students to build Internet of Things prototypes and mobile apps for sustainability problems. The case study follows student teams as they put these skills into practice under time and material constraints.',
    year: 2023,
    pdf: uploads + 'An_explorative_case_study_on_effects_of_a_makeathon_for_SDGs_on_middle_school_students_learning_and_democratic_empowerment.pdf'
  }
];

export const funding = [
  [2024, [
    ['Inspire Tech – Bridging Minds, Building Futures', 1000], ['Uplift', 200],
    ['Pixify', 200], ['Venture Up', 300], ['Wieve Epilogue Hackathon', 800]
  ]],
  [2023, [
    ['STEAM For Social Good', 2000], ['STREAM-D', 997], ['PYCAMP', 315],
    ['Discovering STEM: A Primer for Non-Engineering Undergraduates', 200],
    ['RebootEd – Gateway to Technology', 200], ['UDAAN', 200]
  ]],
  [2022, [
    ['STEAM For Social Good', 1994], ['STREAM-D', 992], ['STEP-UP', 150], ['MATT', 200], ['i5', 4500]
  ]],
  [2021, [['RSTEP', 2000]]]
].flatMap(([year, projects]) => projects.map(([title, amount], index) => ({
  slug: 'funding-' + year + '-' + (index + 1), title, year, amountCents: amount * 100
})));
