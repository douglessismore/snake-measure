/**
 * Snake Measure → Google Sheet + Drive.
 *
 * Every measurement the app saves is appended as a row to a Google Sheet called
 * "Snake log", and its photos are saved in a Drive folder called "Snake log photos".
 * This script runs in YOUR Google account; the app only knows its web-app URL and a
 * secret token, both of which stay on your phone.
 *
 * Setup (about 3 minutes):
 *   1. Go to script.google.com, click "New project", delete the sample code and paste
 *      this whole file in. Name the project "Snake Measure".
 *   2. Choose the function "setup" in the toolbar and click Run. Approve the access
 *      it asks for (it's your own script). The Execution log prints your secret token.
 *   3. Deploy → New deployment → type "Web app". Execute as: Me. Who has access:
 *      Anyone. Click Deploy and copy the Web app URL.
 *   4. In the app: Settings → Google Sheet. Paste the URL and the token, tap Test.
 *
 * "Anyone" only means the URL can be called without a Google sign-in; every request
 * must carry the token, and the URL itself is long and unguessable. To cut access
 * off, run "rotateToken" (the app then needs the new token) or archive the deployment.
 */

const SHEET_NAME = 'Snake log';
const FOLDER_NAME = 'Snake log photos';
const HEADERS = [
  'Measurement ID', 'Date', 'Animal', 'Species', 'Measured', 'Length (in)', 'Length (cm)',
  'Give or take (in)', 'Photos used', 'Photo spread (in)', 'Each photo (in)', 'Phone tilt corrected (°)',
  'Pennies', 'Method', 'Measured photo', 'Original photo', 'Logged at',
];

function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TOKEN')) props.setProperty('TOKEN', Utilities.getUuid().replace(/-/g, ''));
  const sheet = sheet_();
  folder_();
  Logger.log('Sheet: ' + sheet.getParent().getUrl());
  Logger.log('Your secret token (paste into the app): ' + props.getProperty('TOKEN'));
}

function rotateToken() {
  PropertiesService.getScriptProperties().setProperty('TOKEN', Utilities.getUuid().replace(/-/g, ''));
  Logger.log('New token: ' + PropertiesService.getScriptProperties().getProperty('TOKEN'));
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || body.token !== token) return json_({ ok: false, error: 'Wrong token' });
    if (body.action === 'ping') {
      const sheet = sheet_();
      return json_({ ok: true, sheetUrl: sheet.getParent().getUrl() });
    }
    if (body.action === 'log') return json_(log_(body));
    return json_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function log_(m) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = sheet_();
    // the app retries until it hears back, so ignore a measurement already logged
    const found = sheet.getRange('A:A').createTextFinder(m.id).matchEntireCell(true).findNext();
    if (found) return { ok: true, duplicate: true, row: found.getRow() };

    const folder = folder_();
    const links = {};
    (m.images || []).forEach(function (img) {
      const blob = Utilities.newBlob(Utilities.base64Decode(img.b64), 'image/jpeg', img.name);
      links[img.kind] = folder.createFile(blob).getUrl();
    });
    const row = [
      m.id, new Date(m.takenAt), m.animal, m.species, m.measured, m.lengthIn, m.lengthCm,
      m.plusMinusIn, m.photos, m.spreadIn, m.perPhotoIn, m.tiltDeg, m.pennies, m.method,
      links.annotated || '', links.original || '', new Date(),
    ];
    sheet.appendRow(row);
    return { ok: true, row: sheet.getLastRow() };
  } finally {
    lock.releaseLock();
  }
}

function sheet_() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('SHEET_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    props.setProperty('SHEET_ID', ss.getId());
    const sh = ss.getSheets()[0];
    sh.setName('Measurements');
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sh.getRange('B:B').setNumberFormat('mmm d, yyyy h:mm am/pm');
    sh.getRange('Q:Q').setNumberFormat('mmm d, yyyy h:mm am/pm');
  }
  return ss.getSheets()[0];
}

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate */ } }
  const f = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
