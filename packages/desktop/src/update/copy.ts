import type { LocaleCode } from '../window/leave-prompt.js';

/** The update window's wording; `{version}` is the new release, `{current}` the running one. */
export interface UpdateCopy {
  readonly available: string;
  readonly yours: string;
  readonly savesWarning: string;
  readonly update: string;
  readonly playCurrent: string;
  readonly notNow: string;
  readonly notes: string;
  readonly downloading: string;
  /** `{received}` and `{total}` are megabytes. */
  readonly progress: string;
  readonly cancel: string;
  readonly installing: string;
  readonly restarts: string;
  readonly failed: string;
  readonly failedDownload: string;
  readonly failedDamaged: string;
  /** `{size}` is gigabytes. */
  readonly failedDisk: string;
  readonly failedInstall: string;
  readonly retry: string;
  readonly downloadPage: string;
  readonly manualWindows: string;
  readonly manualLinux: string;
}

export const UPDATE_COPY: Readonly<Record<LocaleCode, UpdateCopy>> = {
  eng: {
    available: 'Version {version} is available',
    yours: 'You have version {current}.',
    savesWarning:
      'Saved games from version {current} will not load in version {version}. To finish one first, keep playing on {current} and update later.',
    update: 'Update',
    playCurrent: 'Play version {current}',
    notNow: 'Not now',
    notes: "What's new",
    downloading: 'Downloading version {version}',
    progress: '{received} of {total} MB',
    cancel: 'Cancel',
    installing: 'Installing version {version}',
    restarts: 'The game closes now and starts again by itself once the new version is installed.',
    failed: 'The update was not installed',
    failedDownload: 'The download did not finish. Check your connection and try again.',
    failedDamaged: 'The downloaded file is not the one we published, so it was removed. Try again.',
    failedDisk: 'There is not enough free disk space. The update needs about {size} GB.',
    failedInstall:
      'The installer could not start. Windows or an antivirus may have blocked it. You can download the new version from the website and install it yourself.',
    retry: 'Try again',
    downloadPage: 'Open the download page',
    manualWindows:
      'This copy is installed for all users, so it cannot update itself. Uninstall it, then install the new version from the website. Your saves and maps stay.',
    manualLinux:
      'The game cannot replace its AppImage file where it lies. Download the new one from the website. Your saves and maps stay.',
  },
  pol: {
    available: 'Dostępna jest wersja {version}',
    yours: 'Masz wersję {current}.',
    savesWarning:
      'Zapisane gry z wersji {current} nie wczytają się w wersji {version}. Jeśli chcesz którąś dokończyć, graj dalej na {current} i zaktualizuj później.',
    update: 'Zaktualizuj',
    playCurrent: 'Graj na wersji {current}',
    notNow: 'Nie teraz',
    notes: 'Co nowego',
    downloading: 'Pobieranie wersji {version}',
    progress: '{received} z {total} MB',
    cancel: 'Anuluj',
    installing: 'Instalowanie wersji {version}',
    restarts: 'Gra się teraz zamknie i sama uruchomi ponownie, gdy nowa wersja będzie zainstalowana.',
    failed: 'Aktualizacja nie została zainstalowana',
    failedDownload: 'Pobieranie nie doszło do końca. Sprawdź połączenie i spróbuj ponownie.',
    failedDamaged:
      'Pobrany plik nie jest tym, który opublikowaliśmy, więc został usunięty. Spróbuj ponownie.',
    failedDisk: 'Za mało wolnego miejsca na dysku. Aktualizacja potrzebuje około {size} GB.',
    failedInstall:
      'Instalator nie mógł się uruchomić. Mógł go zablokować Windows albo antywirus. Możesz pobrać nową wersję ze strony i zainstalować ją samodzielnie.',
    retry: 'Spróbuj ponownie',
    downloadPage: 'Otwórz stronę pobierania',
    manualWindows:
      'Ta kopia jest zainstalowana dla wszystkich użytkowników, więc nie może zaktualizować się sama. Odinstaluj ją, a potem zainstaluj nową wersję ze strony. Zapisy i mapy zostają.',
    manualLinux:
      'Gra nie może podmienić swojego pliku AppImage w miejscu, w którym leży. Pobierz nowy ze strony. Zapisy i mapy zostają.',
  },
  ger: {
    available: 'Version {version} ist verfügbar',
    yours: 'Du hast Version {current}.',
    savesWarning:
      'Spielstände aus Version {current} lassen sich in Version {version} nicht laden. Wenn du einen noch beenden willst, spiele auf {current} weiter und aktualisiere später.',
    update: 'Aktualisieren',
    playCurrent: 'Version {current} spielen',
    notNow: 'Nicht jetzt',
    notes: 'Was ist neu',
    downloading: 'Version {version} wird heruntergeladen',
    progress: '{received} von {total} MB',
    cancel: 'Abbrechen',
    installing: 'Version {version} wird installiert',
    restarts:
      'Das Spiel schließt sich jetzt und startet von selbst neu, sobald die neue Version installiert ist.',
    failed: 'Das Update wurde nicht installiert',
    failedDownload: 'Der Download wurde nicht abgeschlossen. Prüfe deine Verbindung und versuche es erneut.',
    failedDamaged:
      'Die heruntergeladene Datei ist nicht die, die wir veröffentlicht haben, und wurde entfernt. Versuche es erneut.',
    failedDisk: 'Nicht genug freier Speicherplatz. Das Update braucht etwa {size} GB.',
    failedInstall:
      'Das Installationsprogramm konnte nicht starten. Windows oder ein Virenschutz hat es möglicherweise blockiert. Du kannst die neue Version von der Website herunterladen und selbst installieren.',
    retry: 'Erneut versuchen',
    downloadPage: 'Download-Seite öffnen',
    manualWindows:
      'Diese Kopie ist für alle Benutzer installiert und kann sich deshalb nicht selbst aktualisieren. Deinstalliere sie und installiere dann die neue Version von der Website. Spielstände und Karten bleiben erhalten.',
    manualLinux:
      'Das Spiel kann seine AppImage-Datei an ihrem Ort nicht ersetzen. Lade die neue von der Website herunter. Spielstände und Karten bleiben erhalten.',
  },
  rus: {
    available: 'Доступна версия {version}',
    yours: 'У вас версия {current}.',
    savesWarning:
      'Сохранения из версии {current} не загрузятся в версии {version}. Если хотите доиграть одно из них, играйте дальше на {current} и обновитесь позже.',
    update: 'Обновить',
    playCurrent: 'Играть на версии {current}',
    notNow: 'Не сейчас',
    notes: 'Что нового',
    downloading: 'Загрузка версии {version}',
    progress: '{received} из {total} МБ',
    cancel: 'Отмена',
    installing: 'Установка версии {version}',
    restarts: 'Игра сейчас закроется и сама запустится снова, когда новая версия будет установлена.',
    failed: 'Обновление не установлено',
    failedDownload: 'Загрузка не завершилась. Проверьте соединение и попробуйте снова.',
    failedDamaged: 'Загруженный файл не тот, который мы опубликовали, поэтому он удалён. Попробуйте снова.',
    failedDisk: 'Недостаточно свободного места на диске. Обновлению нужно около {size} ГБ.',
    failedInstall:
      'Установщик не смог запуститься. Возможно, его заблокировал Windows или антивирус. Можно скачать новую версию с сайта и установить её самостоятельно.',
    retry: 'Попробовать снова',
    downloadPage: 'Открыть страницу загрузки',
    manualWindows:
      'Эта копия установлена для всех пользователей, поэтому не может обновиться сама. Удалите её, затем установите новую версию с сайта. Сохранения и карты останутся.',
    manualLinux:
      'Игра не может заменить свой файл AppImage там, где он лежит. Скачайте новый с сайта. Сохранения и карты останутся.',
  },
  ita: {
    available: 'È disponibile la versione {version}',
    yours: 'Hai la versione {current}.',
    savesWarning:
      'I salvataggi della versione {current} non si caricano nella versione {version}. Se vuoi finirne uno, continua a giocare con la {current} e aggiorna più tardi.',
    update: 'Aggiorna',
    playCurrent: 'Gioca con la versione {current}',
    notNow: 'Non ora',
    notes: 'Novità',
    downloading: 'Download della versione {version}',
    progress: '{received} di {total} MB',
    cancel: 'Annulla',
    installing: 'Installazione della versione {version}',
    restarts: 'Il gioco ora si chiude e si riavvia da solo quando la nuova versione è installata.',
    failed: "L'aggiornamento non è stato installato",
    failedDownload: 'Il download non è terminato. Controlla la connessione e riprova.',
    failedDamaged: 'Il file scaricato non è quello che abbiamo pubblicato, quindi è stato rimosso. Riprova.',
    failedDisk: "Spazio libero su disco insufficiente. L'aggiornamento richiede circa {size} GB.",
    failedInstall:
      'Il programma di installazione non è partito. Windows o un antivirus potrebbe averlo bloccato. Puoi scaricare la nuova versione dal sito e installarla da te.',
    retry: 'Riprova',
    downloadPage: 'Apri la pagina di download',
    manualWindows:
      'Questa copia è installata per tutti gli utenti, quindi non può aggiornarsi da sola. Disinstallala, poi installa la nuova versione dal sito. Salvataggi e mappe restano.',
    manualLinux:
      'Il gioco non può sostituire il suo file AppImage dove si trova. Scarica quello nuovo dal sito. Salvataggi e mappe restano.',
  },
  chs: {
    available: '版本 {version} 已发布',
    yours: '你的版本是 {current}。',
    savesWarning:
      '版本 {current} 的存档无法在版本 {version} 中读取。如果想先打完某个存档，请继续使用 {current}，稍后再更新。',
    update: '更新',
    playCurrent: '使用版本 {current} 游戏',
    notNow: '暂不更新',
    notes: '更新内容',
    downloading: '正在下载版本 {version}',
    progress: '{received} / {total} MB',
    cancel: '取消',
    installing: '正在安装版本 {version}',
    restarts: '游戏现在会关闭，新版本安装完成后会自动重新启动。',
    failed: '更新未安装',
    failedDownload: '下载未完成。请检查网络连接后重试。',
    failedDamaged: '下载的文件与我们发布的不一致，已被删除。请重试。',
    failedDisk: '磁盘可用空间不足。更新大约需要 {size} GB。',
    failedInstall: '安装程序无法启动，可能被 Windows 或杀毒软件拦截。你可以从网站下载新版本并自行安装。',
    retry: '重试',
    downloadPage: '打开下载页面',
    manualWindows:
      '此副本是为所有用户安装的，因此无法自行更新。请先卸载，再从网站安装新版本。存档和地图会保留。',
    manualLinux: '游戏无法替换当前位置的 AppImage 文件。请从网站下载新文件。存档和地图会保留。',
  },
  cht: {
    available: '版本 {version} 已發布',
    yours: '你的版本是 {current}。',
    savesWarning:
      '版本 {current} 的存檔無法在版本 {version} 中讀取。如果想先打完某個存檔，請繼續使用 {current}，稍後再更新。',
    update: '更新',
    playCurrent: '使用版本 {current} 遊戲',
    notNow: '暫不更新',
    notes: '更新內容',
    downloading: '正在下載版本 {version}',
    progress: '{received} / {total} MB',
    cancel: '取消',
    installing: '正在安裝版本 {version}',
    restarts: '遊戲現在會關閉，新版本安裝完成後會自動重新啟動。',
    failed: '更新未安裝',
    failedDownload: '下載未完成。請檢查網路連線後重試。',
    failedDamaged: '下載的檔案與我們發布的不一致，已被刪除。請重試。',
    failedDisk: '磁碟可用空間不足。更新大約需要 {size} GB。',
    failedInstall: '安裝程式無法啟動，可能被 Windows 或防毒軟體攔截。你可以從網站下載新版本並自行安裝。',
    retry: '重試',
    downloadPage: '開啟下載頁面',
    manualWindows:
      '此副本是為所有使用者安裝的，因此無法自行更新。請先解除安裝，再從網站安裝新版本。存檔和地圖會保留。',
    manualLinux: '遊戲無法取代目前位置的 AppImage 檔案。請從網站下載新檔案。存檔和地圖會保留。',
  },
};

/** The language tag of each locale, which picks the page's fonts and a screen reader's voice. */
export const LANGUAGE_TAG: Readonly<Record<LocaleCode, string>> = {
  eng: 'en',
  pol: 'pl',
  ger: 'de',
  rus: 'ru',
  ita: 'it',
  chs: 'zh-Hans',
  cht: 'zh-Hant',
};

/** The website's path prefix of each language, as its download and release pages use it. */
const SITE_LOCALE_PATH: Readonly<Record<LocaleCode, string>> = {
  eng: '',
  pol: 'pl/',
  ger: 'de/',
  rus: 'ru/',
  ita: 'it/',
  chs: 'zh-Hans/',
  cht: 'zh-Hant/',
};

export function siteUrl(site: string, path: string): string {
  return `${site.replace(/\/+$/, '')}/${path}`;
}

function sitePage(site: string, locale: LocaleCode, path: string): string {
  return siteUrl(site, `${SITE_LOCALE_PATH[locale]}${path}`);
}

export function downloadPageUrl(site: string, locale: LocaleCode): string {
  return sitePage(site, locale, 'download/');
}

export function releaseNotesUrl(site: string, locale: LocaleCode, version: string): string {
  return sitePage(site, locale, `releases/${version}/`);
}
