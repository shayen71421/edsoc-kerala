const previewPoster = '/images/chapter.jpg';

export const sampleAchievements = ['Sample achievement 2', 'Sample achievement 3'].map((title, index) => ({
  slug: 'layout-achievement-' + index, title, description: 'Layout sample for testing the achievement carousel.',
  poster: index ? undefined : previewPoster, posterAlt: 'Chapter members', sample: true
}));

export const sampleEvents = ['Sample workshop', 'Sample student meetup', 'Sample webinar'].map((title, index) => ({
  slug: 'layout-event-' + index, title, posterTitle: title, programme: 'Layout sample',
  theme: ['orange', 'light', 'dark'][index], date: '2027-01-0' + (index + 1), sample: true
}));

export const sampleUpcomingEvents = ['Teacher development workshop', 'Student branch meetup', 'Chapter webinar', 'Engineering education session'].map((title, index) => ({
  slug: 'layout-upcoming-' + index, title: 'Sample: ' + title, date: '2027-02-0' + (index + 1), sample: true
}));
