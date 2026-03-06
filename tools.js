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

//#endregion

//#region Static

const fileCount = 7148;

const options = [
  "將 Hex 編碼轉換為文字",
  "版本更新 [EXDOld, JPNew, JPOld]",
  "整合他人版本 [EXD, CNNew]",
  "處理簡體文本 [CNNew]",
  "產生英文版檔案 [ENNew]",
];

const regAllHans = /^[\u201C\u201D\u3000-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/u;
const regHans = /[\u201C\u201D\u2026\u3000-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/u;
const regEnglish = /^[A-Za-z\s/-<>\.\"]+/;
const regJPHans = /[\u3000-\u30FF\u4E00-\u9FFF]+/u;
const regKana = /[\u3040-\u30FF]+|[々〆〤]+/u;
const regFullWidth = /[\uFF00-\uFFEF]+/u;
const regHasMark = /[■＄×△□◎♪♥ÄÉ☆▼▽▲△<>«»（）]+/u;
const regMark = /^[…！？。"]+$/;

//#endregion

//#region Utils

const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";
const pgsConfig = (str) => [{ format: format(fmtPath(str)), barsize: 20 }, progress.Presets.shades_classic];
const fmtPath = (str) =>
  str
    .replace(".exd.csv", "")
    .replace("\\quest\\", "\\q\\")
    .replace("\\custom\\", "\\c\\")
    .replace("\\cut_scene\\", "\\cs\\")
    .padEnd(60, " ");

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
      await readFilesPath(folder).forEach((file) => hex2txt(file));
      break;
    case 1:
      readFilesPath("JPNew").forEach((file) => old2new(file));
      break;
    case 2:
      readFilesPath("EXD").forEach((file) => mergeOthers(file));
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
  const bar = new progress.SingleBar(...pgsConfig(file));
  bar.start(sourceLines.length, 0);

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
    bar.increment();
    return line;
  });

  newLines.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  writeExdFile(file, newLines);
  bar.stop();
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

const old2new = (JPNew) => {
  const EXDNew = JPNew.replace("JPNew", "EXD");
  const EXDEANew = JPNew.replace("JPNew", "EXDEA");
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");

  if (fs.existsSync(EXDNew) && fs.existsSync(EXDEANew)) return;

  const JNArr = readLines(JPNew);
  const JOArr = fs.existsSync(JPOld) ? readLines(JPOld) : null;
  const EOArr = fs.existsSync(EXDOld) ? readLines(EXDOld) : null;

  const joMap = new Map();
  if (JOArr) JOArr.forEach((l) => joMap.set(l.split('","')[0], l));
  const eoMap = new Map();
  if (EOArr) EOArr.forEach((l) => eoMap.set(l.split('","')[0], l));

  const ENArr = [];
  const ENEAArr = [];
  const bar = new progress.SingleBar(...pgsConfig(EXDNew));
  bar.start(JNArr.length, 0);

  JNArr.forEach((JNLine) => {
    const id = JNLine.split('","')[0];
    const JOLine = joMap.get(id);
    const EOLine = eoMap.get(id);

    const JAStr = JNLine.split('","');
    const JOStr = JOLine?.split('","');
    const EOStr = EOLine?.split('","');
    const oldStr = new Array(JAStr.length);

    const ENStr = JAStr.map((str, i) => {
      if (JNLine === JOLine && EOStr && !regMark.test(EOStr[i]) && !/^(0|0"|")$/.test(EOStr[i]) && regJPHans.test(JNLine)) {
        if ((regHans.test(str) || regKana.test(str) || regEnglish.test(str)) && !regMark.test(str) && regHans.test(EOStr[i]))
          return EOStr[i];
        if (regKana.test(str) && regEnglish.test(EOStr[i])) return EOStr[i];
        if (regMark.test(str) && JPNew.includes("companion")) return EOStr[i];
      }
      if ((regHasMark.test(str) || regMark.test(str)) && EOStr?.[i] && regHans.test(EOStr[i]) && !regMark.test(EOStr[i])) return EOStr[i];
      if (JOStr && JOStr[i] === JAStr[i] && EOStr?.[i] && regHans.test(EOStr[i]) && !regMark.test(EOStr[i])) return EOStr[i];

      if (EOStr?.[i] && regHans.test(EOStr[i]) && !regMark.test(EOStr[i]) && !/^[0-9]+$/.test(EOStr[i]) && !/^[0-9]+$/.test(str))
        oldStr[i] = EOStr[i];
      if (EXDNew.includes("enpcresident") && EOStr?.[i] && regHans.test(EOStr[i])) oldStr[i] = EOStr[i];
      return str;
    });

    if (ENStr.length > 1) {
      ENArr.push(ENStr.join('","'));
      const ENEAStr = [...ENStr];
      oldStr.forEach((s, i) => {
        if (s && ENStr[i]?.length) ENEAStr[i] = s;
      });
      ENEAArr.push(ENEAStr.join('","'));
    }
    bar.increment();
  });

  (mkdir(EXDNew), mkdir(EXDEANew));
  writeExdFile(EXDNew, ENArr);
  writeExdFile(EXDEANew, ENEAArr);
  bar.stop();
};

const mergeOthers = (file) => {
  const sourceFolder = "CNNew";
  const otherFile = file.replace("EXD\\", `${sourceFolder}\\`);
  const JPNew = file.replace("EXD\\", "JPNew\\");

  if (!fs.existsSync(otherFile)) return;

  const currentLines = readLines(file);
  const otherLines = readLines(otherFile);
  const jpLines = fs.existsSync(JPNew) ? readLines(JPNew) : [];

  const otherMap = new Map();
  otherLines.forEach((l) => otherMap.set(l.split('","')[0], l));
  const jpMap = new Map();
  jpLines.forEach((l) => jpMap.set(l.split('","')[0], l));

  const bar = new progress.SingleBar(...pgsConfig(file));
  bar.start(currentLines.length, 0);

  const newLines = currentLines.map((line) => {
    const id = line.split('","')[0];
    const otherLine = otherMap.get(id);
    const jpLine = jpMap.get(id);

    if (otherLine && line.includes('","')) {
      const currentCells = line.split('","');
      const otherCells = otherLine.split('","');
      const jpCells = jpLine ? jpLine.split('","') : [];

      let modified = false;
      const updatedCells = currentCells.map((str, x) => {
        const strOth = otherCells[x];
        const strJP = jpCells[x];
        if (strOth === undefined) return str;
        if (!isTranslatable(str)) return str;

        const isUntouchedJp = strJP !== undefined && str === strJP;
        const hasKana = regKana.test(str);
        const isTargetPattern = regFullWidth.test(str) || regHasMark.test(str);

        let shouldReplace = (hasKana || isUntouchedJp || isTargetPattern) && !/^（★.+$/.test(str);
        const fileNameOverrides = ["orchestrion", "racingchocoboname", "title_0", "enpcresident", "pvpranktransient_0"];
        if (fileNameOverrides.some((name) => file.includes(name)) && (hasKana || isUntouchedJp)) shouldReplace = true;

        if (regKana.test(strOth) && !hasKana && regHans.test(str)) shouldReplace = false;

        if (shouldReplace && isTranslatable(strOth) && !regMark.test(strOth)) {
          if (str !== strOth) {
            modified = true;
            return strOth;
          }
        } else if (str === "…………" && strOth?.includes("——")) {
          modified = true;
          return strOth;
        } else if (regMark.test(str) && regKana.test(str) && regHans.test(strOth)) {
          modified = true;
          return strOth;
        }
        return str;
      });
      if (modified) {
        bar.increment();
        return updatedCells.join('","');
      }
    }
    bar.increment();
    return line;
  });

  writeExdFile(file, newLines);
  bar.stop();
};

//#endregion
