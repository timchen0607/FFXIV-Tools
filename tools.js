// 讀取使用者輸入
const readline = require("readline");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

// 檔案路徑處理
const fs = require("fs");
const path = require("path");

// 進度條工具
const progress = require("cli-progress");

// 中文轉換工具
const OpenCC = require("opencc-js");
const cnDictionary = { ...require("./cn2tw"), ...require("./cn2tw-line"), ...require("./cn2tw-file") };

//#region Static

const options = [
  "將 Hex 編碼轉換為文字",
  "版本更新 [EXDOld, JPNew, JPOld]",
  "整合他人版本 [EXD, JPNew, CNNew, CNOld]",
  "處理簡體文本 [CNNew]",
  "產生英文版檔案 [ENNew]",
];

const regHans = /[\u201C\u201D\u2026\u3000-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/u;
const regEnglish = /^[A-Za-z\s/-<>\.\"]+/;
const regKana = /[\u3040-\u30FF]+|[々〆〤]+/u;
const regFullWidth = /[\uFF00-\uFFEF]+/u;
const regHasMark = /[■＄×△□◎♪♥ÄÉ☆▼▽▲△<>«»（）]+/u;
const regMark = /^[…！？。"]+$/;

//#endregion

//#region Utils

const format = (str) => str.padEnd(30, " ") + "{bar}｜{percentage}%｜{value}/{total}";
const pgsConfig = (str) => [{ format: format(str), barsize: 30 }, progress.Presets.shades_classic];

const question = (query) => {
  return new Promise((resolve) => rl.question(query, resolve));
};

const checkFolder = (path) => path && fs.existsSync(path);

const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!folder[0] || !checkFolder(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!folder[0] || !checkFolder(folderPath)) fs.mkdirSync(folderPath);
  }
};

const readFilesPath = (folder) => {
  const fileList = [];
  const readPath = (folder) =>
    fs.readdirSync(folder).forEach((item) => {
      const stats = fs.statSync(path.join(folder, item)).isDirectory();
      if (stats) readPath(path.join(folder, item));
      else fileList.push(path.join(folder, item));
    });
  readPath(folder);
  return fileList;
};

// 統一的檔案讀取與標準化
const readLines = (file) => {
  if (!fs.existsSync(file)) return [];
  let content = fs.readFileSync(file, "utf8");
  if (content.startsWith("\uFEFF")) content = content.slice(1);

  return content
    .replaceAll(/"\r*\n+"/g, `"\n"`)
    .replaceAll(/(?<!")(\r+|\n+)|(\r+|\n+)(?!")/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
};

// 統一的寫入函式 (帶 BOM)
const writeExdFile = (file, lines) => {
  const content = "\uFEFF" + lines.filter((l) => !!l).join("\n");
  fs.writeFileSync(file, content, "utf8");
};

// 智慧判斷函式：判斷是否為「可翻譯的文字內容」
const isTranslatable = (s) => {
  if (!s || s === "0" || s.toLowerCase() === "true" || s.toLowerCase() === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return false;
  return regKana.test(s) || regHans.test(s) || regFullWidth.test(s) || regHasMark.test(s) || s.includes("<hex:");
};

//#endregion

//#region Lobby

const lobby = async () => {
  const width = 50;
  console.log("");
  console.log(`╔${Array(width + 1).join("═")}╗`);
  options.forEach((opt, idx) => console.log(`  ${idx}. ${opt}`));
  console.log("  如需停止請按下 Ctrl + C 關閉程式");
  console.log(`╚${Array(width + 1).join("═")}╝`);
  console.log("");

  let folder;
  let module = Number(await question("請選擇要執行的模組："));
  while (module >= options.length || module < 0) {
    console.log("請輸入正確的模組編號！");
    module = Number(await question("請選擇要執行的模組："));
  }
  console.log(`預計將要執行的模組：[${options[module]}]`);

  switch (module) {
    case 0:
      while (!folder || !checkFolder(folder)) {
        folder = await question("請輸入要執行的資料夾名稱：");
      }
      const hexFiles = readFilesPath(folder);
      const hexBar = new progress.SingleBar(...pgsConfig("Hex 轉換進度："));
      hexBar.start(hexFiles.length, 0);
      hexFiles.forEach((file) => {
        hex2txt(file);
        hexBar.increment();
      });
      hexBar.stop();
      break;
    case 1:
      const updateFiles = readFilesPath("JPNew");
      const updateBar = new progress.SingleBar(...pgsConfig("版本更新進度："));
      updateBar.start(updateFiles.length, 0);
      updateFiles.forEach((file) => {
        old2new(file);
        updateBar.increment();
      });
      updateBar.stop();
      break;
    case 2:
      const mergeFiles = readFilesPath("EXD");
      const mergeBar = new progress.SingleBar(...pgsConfig("整合對照進度："));
      mergeBar.start(mergeFiles.length, 0);
      mergeFiles.forEach((file) => {
        mergeOthers(file);
        mergeBar.increment();
      });
      mergeBar.stop();
      break;
    case 3:
      await processCNNew();
      break;
    case 4:
      await processENNew();
      break;
  }
  console.log(`[${options[module]}] 已完成！`);
  lobby();
};
lobby();

//#endregion

//#region Functions

const hex2txt = (file) => {
  const sourceLines = readLines(file);

  const transformHex = (oldHex) => {
    const hexContent = oldHex.replace(/<hex:|>/g, "");
    const buf = Buffer.from(hexContent, "hex");
    let result = "";
    let lastHex = "";

    let i = 0;
    while (i < buf.length) {
      let char = null;
      let bytesToSkip = 0;
      const b1 = buf[i];

      // 僅處理潛在的多位元 UTF-8 序列 (b1 >= 0x80)
      if (b1 >= 0x80) {
        if (b1 >= 0xe0 && b1 < 0xf0 && i + 2 < buf.length) {
          // 3 bytes (大多數中日文字)
          if ((buf[i + 1] & 0xc0) === 0x80 && (buf[i + 2] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 3).toString("utf8");
            if (regHans.test(potential) || regKana.test(potential) || regFullWidth.test(potential)) {
              char = potential;
              bytesToSkip = 3;
            }
          }
        } else if (b1 >= 0xc0 && b1 < 0xe0 && i + 1 < buf.length) {
          // 2 bytes
          if ((buf[i + 1] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 2).toString("utf8");
            if (regHans.test(potential) || regKana.test(potential) || regFullWidth.test(potential)) {
              char = potential;
              bytesToSkip = 2;
            }
          }
        } else if (b1 >= 0xf0 && b1 < 0xf8 && i + 3 < buf.length) {
          // 4 bytes
          if ((buf[i + 1] & 0xc0) === 0x80 && (buf[i + 2] & 0xc0) === 0x80 && (buf[i + 3] & 0xc0) === 0x80) {
            const potential = buf.slice(i, i + 4).toString("utf8");
            if (regHans.test(potential) || regKana.test(potential) || regFullWidth.test(potential)) {
              char = potential;
              bytesToSkip = 4;
            }
          }
        }
      }

      if (char) {
        if (lastHex) {
          result += `<hex:${lastHex}>`;
          lastHex = "";
        }
        result += char;
        i += bytesToSkip;
      } else {
        lastHex += buf[i].toString(16).toUpperCase().padStart(2, "0");
        i++;
      }
    }

    if (lastHex) result += `<hex:${lastHex}>`;
    return result.replaceAll(/<hex:>/g, "");
  };

  const newLines = sourceLines.map((line) => {
    line = line.replaceAll(/>\x03/g, "03>").replaceAll(/\x03/g, "<hex:03>").replaceAll("\uFEFF", "");
    line = line.replaceAll(/<hex:.*?>/g, (match) => transformHex(match));
    return line;
  });

  newLines.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  writeExdFile(file, newLines);
  if (file.includes("_chs.exd")) fs.renameSync(file, file.replace("_chs.exd", "_ja.exd"));
  if (file.includes("_tc.exd")) fs.renameSync(file, file.replace("_tc.exd", "_ja.exd"));
};

const processCNNew = async () => {
  const folder = "CNNew";
  if (!checkFolder(folder)) return;

  const files = readFilesPath(folder);
  const bar = new progress.SingleBar(...pgsConfig("CNNew 處理進度："));
  bar.start(files.length, 0);

  const tagFull = "<hex:022903EB0203>";
  const tagName = "<hex:022C0DFF07022903EB0203FF02200203>";
  const playerTagsReg = `(${tagFull}|${tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`;

  files.forEach((file) => {
    let lines = readLines(file);
    let content = lines.join("\n");

    // 1. 簡轉繁
    content = OpenCC.CustomConverter(cnDictionary.prepare)(content);
    content = OpenCC.Converter({ from: "cn", to: "twp" })(content);
    cnDictionary.default.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
    cnDictionary.line.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));

    let fName = path.basename(file, ".exd.csv");
    if (cnDictionary[fName]) {
      cnDictionary[fName].forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
    }

    // 2. 智慧對照與姓名模式
    const jpPath = file.replace("CNNew", "JPNew");
    let processedLines = content.split("\n");

    if (fs.existsSync(jpPath)) {
      const jpLines = readLines(jpPath);
      const jpMap = new Map();
      jpLines.forEach((l) => {
        const id = l.split('","')[0];
        if (id) jpMap.set(id, l);
      });

      processedLines = processedLines.map((line) => {
        const id = line.split('","')[0];
        const jpLine = jpMap.get(id);
        if (!jpLine || !line.includes('","')) return line;

        const cells = line.slice(1, -1).split('","');
        const jpCells = jpLine.slice(1, -1).split('","');

        const updatedCells = cells.map((str, x) => {
          const strJP = jpCells[x];
          if (strJP === undefined) return str;

          let newStr = str;
          if (regKana.test(newStr) && newStr !== strJP) newStr = strJP;
          if (strJP.includes(tagName) && newStr.includes(tagFull)) newStr = newStr.replaceAll(tagFull, tagName);
          else if (strJP.includes(tagFull) && newStr.includes(tagName)) newStr = newStr.replaceAll(tagName, tagFull);
          newStr = newStr.replace(new RegExp(`([\\u4E00-\\u9FFF])${playerTagsReg}`, "g"), "$1 $2");
          newStr = newStr.replace(new RegExp(`${playerTagsReg}([\\u4E00-\\u9FFF])`, "g"), "$1 $2");

          return newStr;
        });
        return '"' + updatedCells.join('","') + '"';
      });
    }

    writeExdFile(file, processedLines);
    bar.increment();
  });
  bar.stop();
};

const processENNew = async () => {
  const folder = "ENNew";
  if (!checkFolder(folder)) return;

  const files = readFilesPath(folder);
  const bar = new progress.SingleBar(...pgsConfig("ENNew 處理進度："));
  bar.start(files.length, 0);

  files.forEach((file) => {
    // 尋找對應的中文原始檔
    let exdPath = file.replace("ENNew\\", `..\\FFXIV-TWN\\EXDOG\\`).replace("_en.exd", "_ja.exd");
    if (!fs.existsSync(exdPath)) {
      bar.increment();
      return;
    }

    const targetLines = readLines(file); // 英文結構檔
    const sourceLines = readLines(exdPath); // 中文翻譯檔

    // 建立中文資料索引
    const sourceMap = new Map();
    sourceLines.forEach((line) => {
      const id = line.split('","')[0];
      if (id) sourceMap.set(id, line);
    });

    const outputLines = targetLines.map((line) => {
      const id = line.split('","')[0];
      const sourceLine = sourceMap.get(id);
      if (!sourceLine || !line.includes('","')) return line;

      const targetCells = line.split('","');
      const sourceCells = sourceLine.split('","');

      const updatedCells = targetCells.map((str, x) => {
        const strSource = sourceCells[x];
        if (strSource === undefined) return str;

        // 優化判斷：如果原始資料是可翻譯文本 (中文) 且不含日文假名，則替換進去
        if (isTranslatable(strSource) && !regKana.test(strSource)) {
          return strSource;
        }
        return str;
      });

      return updatedCells.join('","');
    });

    const enExdDir = file.replace("ENNew\\", `ENEXD\\`);
    mkdir(enExdDir);
    writeExdFile(enExdDir, outputLines);
    bar.increment();
  });

  bar.stop();
};

/**
 * 版本更新核心決策邏輯：決定是否從舊版翻譯 (EXDOld) 繼承內容到新版 (EXDNew)
 */
const decideTranslation = (id, index, newVal, oldJPVal, oldEXDVal, isCompanion) => {
  // 如果沒有舊版翻譯，直接回傳新版日文
  if (!oldEXDVal || oldEXDVal === "0" || oldEXDVal === '""' || oldEXDVal === '"') return newVal;

  // 1. 基本一致性判斷：如果日文沒變，且舊翻譯是有效文字 (含有漢字)
  const isJPSame = oldJPVal === newVal;
  const isOldTransValid = regHans.test(oldEXDVal) && !regMark.test(oldEXDVal);

  if (isJPSame && isOldTransValid) {
    // 排除純標點符號或特定空值
    if (regMark.test(newVal)) return newVal;

    // 如果新值含有漢字、假名或英文，且舊翻譯有意義
    if (regHans.test(newVal) || regKana.test(newVal) || regEnglish.test(newVal)) {
      return oldEXDVal;
    }

    // 特殊處理 companion 檔案
    if (isCompanion && regMark.test(newVal)) return oldEXDVal;
  }

  // 2. 標記處理：如果新值含有特殊標記符號，優先考慮繼承舊版漢字翻譯
  if ((regHasMark.test(newVal) || regMark.test(newVal)) && isOldTransValid) {
    return oldEXDVal;
  }

  return newVal;
};

const old2new = (JPNewPath) => {
  const EXDNewDir = JPNewPath.replace("JPNew", "EXD");
  const JPOldPath = JPNewPath.replace("JPNew", "JPOld");
  const EXDOldPath = JPNewPath.replace("JPNew", "EXDOld");

  const JNLines = readLines(JPNewPath);
  const JOLines = fs.existsSync(JPOldPath) ? readLines(JPOldPath) : [];
  const EOLines = fs.existsSync(EXDOldPath) ? readLines(EXDOldPath) : [];

  // 建立高效索引 Map
  const buildIdMap = (lines) => {
    const map = new Map();
    lines.forEach((line) => {
      const id = line.split('","', 1)[0];
      if (id) map.set(id, line);
    });
    return map;
  };

  const joMap = buildIdMap(JOLines);
  const eoMap = buildIdMap(EOLines);

  const ENResults = [];
  const isCompanion = JPNewPath.toLowerCase().includes("companion");

  JNLines.forEach((JNLine) => {
    const cells = JNLine.split('","');
    const id = cells[0];
    const JOLine = joMap.get(id);
    const EOLine = eoMap.get(id);

    // 只有在 ID 匹配時才解析舊版資料
    const JOCells = JOLine ? JOLine.split('","') : null;
    const EOCells = EOLine ? EOLine.split('","') : null;

    const currentEXDCells = new Array(cells.length);

    cells.forEach((val, i) => {
      if (i === 0) {
        currentEXDCells[i] = val;
        return;
      }

      const oldJPVal = JOCells?.[i];
      const oldEXDVal = EOCells?.[i];

      // 執行決策邏輯 (保守策略)
      currentEXDCells[i] = decideTranslation(id, i, val, oldJPVal, oldEXDVal, isCompanion);
    });

    if (cells.length > 1) {
      ENResults.push(currentEXDCells.join('","'));
    }
  });

  mkdir(EXDNewDir);
  writeExdFile(EXDNewDir, ENResults);
};

const mergeOthers = (file) => {
  const sourceFolder = "CNNew";
  const otherFile = file.replace("EXD\\", `${sourceFolder}\\`);
  const cnOldFile = file.replace("EXD\\", "CNOld\\");
  const JPNew = file.replace("EXD\\", "JPNew\\");

  if (!fs.existsSync(otherFile)) return;

  const currentLines = readLines(file);
  const otherLines = readLines(otherFile);
  const jpLines = fs.existsSync(JPNew) ? readLines(JPNew) : [];
  const cnOldLines = fs.existsSync(cnOldFile) ? readLines(cnOldFile) : [];

  const otherMap = new Map();
  otherLines.forEach((l) => otherMap.set(l.split('","')[0], l));
  const jpMap = new Map();
  jpLines.forEach((l) => jpMap.set(l.split('","')[0], l));
  const cnOldMap = new Map();
  cnOldLines.forEach((l) => cnOldMap.set(l.split('","')[0], l));

  const newLines = currentLines.map((line) => {
    const id = line.split('","')[0];
    const otherLine = otherMap.get(id);
    const jpLine = jpMap.get(id);
    const cnOldLine = cnOldMap.get(id);

    if (otherLine && line.includes('","')) {
      const currentCells = line.split('","');
      const otherCells = otherLine.split('","');
      const jpCells = jpLine ? jpLine.split('","') : [];
      const cnOldCells = cnOldLine ? cnOldLine.split('","') : [];

      const updatedCells = currentCells.map((str, x) => {
        const strOth = otherCells[x];
        const strJP = jpCells[x];
        const strCNO = cnOldCells[x];

        if (strOth === undefined) return str;
        if (!isTranslatable(str)) return str;

        const isUntouchedJp = strJP !== undefined && str === strJP;
        const hasKana = regKana.test(str);
        const othHasKana = regKana.test(strOth);
        const isTargetPattern = regFullWidth.test(str) || regHasMark.test(str);

        // 基本邏輯：處理假名、未動過的日文或目標格式
        let shouldReplace = (hasKana || isUntouchedJp || isTargetPattern) && !/^（★.+$/.test(str);
        const fileNameOverrides = ["orchestrion", "racingchocoboname", "title_0", "enpcresident", "pvpranktransient_0"];
        if (fileNameOverrides.some((name) => file.includes(name)) && (hasKana || isUntouchedJp)) shouldReplace = true;

        // 排除掉新簡中含有假名的情況
        if (othHasKana && !hasKana && regHans.test(str)) shouldReplace = false;

        // 新增邏輯：當 EXD 已翻譯 (!= JP) 但與舊簡中一致 (== CNO)，代表是通用翻譯，套用新簡中的更新
        if (!shouldReplace && strJP !== undefined && str !== strJP && str === strCNO) {
          if (!othHasKana && isTranslatable(strOth)) {
            shouldReplace = true;
          }
        }

        if (shouldReplace && isTranslatable(strOth) && !regMark.test(strOth)) {
          return strOth;
        } else if (str === "…………" && strOth?.includes("——")) {
          return strOth;
        } else if (regMark.test(str) && regKana.test(str) && regHans.test(strOth)) {
          return strOth;
        }
        return str;
      });
      return updatedCells.join('","');
    }
    return line;
  });

  writeExdFile(file, newLines);
};

//#endregion
