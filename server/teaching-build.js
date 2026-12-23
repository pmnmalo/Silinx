// The side panel's Teaching tab on the local server (#10119, core/teaching-tab.js): shown when the server is a
// development build's, a checkout at a commit that is not the release's tag or the development zip; hidden in a release's
// (its zip or its tagged commit). For this tab alone: no other feature asks (#9159).
import fs from 'node:fs';
import path from 'node:path';
import { VERSION } from '../core/version.js';
import { buildInfo } from './build-commit.js';

/** The file the development zip carries (scripts/package-release.mjs dev): it has no git to tell. */
const MARK = 'server/teaching-tab.json';
/** Marks the app packaged in the folder `app` as the development zip's, when `version` is 'dev'. */
export function markTeachingBuild(app, version) {
  if (version === 'dev') fs.writeFileSync(path.join(app, MARK), `${JSON.stringify({ teachingTab: true })}\n`);
}

/** Whether the Silinx in the folder `root` shows the Teaching tab. (Its own .git: a release unzipped inside another
 *  repository is not a checkout.) */
export function teachingBuild(root, version = VERSION) {
  if (fs.existsSync(path.join(root, MARK))) return true;
  return fs.existsSync(path.join(root, '.git')) && !!buildInfo(root, version, {});
}

const LINE = 'const SERVER_DEVELOPMENT = false;';
/** core/teaching-tab.js's route on `app`, before core/'s: its script, saying whether the tab is shown (`shown`, else as the
 *  build says, asked once). In the script itself: known as the page's modules load, with no request and nothing flashing. */
export function mountTeachingTab(app, root, shown = null) {
  app.get('/core/teaching-tab.js', (req, res) => {
    shown ??= teachingBuild(root);
    const text = fs.readFileSync(path.join(root, 'core/teaching-tab.js'), 'utf8');
    res.type('text/javascript').set('Cache-Control', 'public, max-age=0').send(shown ? text.replace(LINE, LINE.replace('false', 'true')) : text);
  });
}
