import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import './globals.css';
import './site.css';

export const metadata = {
  title: 'IEEE Education Society Kerala Chapter',
  description: 'A Kerala-wide community advancing engineering education through professional development, student chapters and outreach.'
};

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
