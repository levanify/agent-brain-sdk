/** One browser for the tests of what people see. It is the Chrome of this computer, which GitHub's machines have too. Without one, name another in CHROMIUM. */
import { chromium } from 'playwright';

export const browser = () => chromium.launch(process.env['CHROMIUM'] ? { executablePath: process.env['CHROMIUM'] } : { channel: 'chrome' });
