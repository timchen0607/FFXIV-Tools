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

// 中日對照字典
const jpDictionary = JSON.parse(fs.readFileSync("./jp2tw.json", "utf8"));

//#endregion

//#region Static

// 檔案數量
const fileCount = 7148;

// 模組列表
const options = [
  "將 Hex 編碼轉換為文字",
  "將簡體中文轉換為正體中文",
  "版本更新[EXDOld, JPNew, JPOld]",
  "整合他人版本[EXD, EXDOth](智慧對照)",
  "調整玩家姓名顯示模式[EXD, JPNew, JPOld]",
  "字典更新[EXDOld, JPNew, JPOld]",
  // "列出版本細微差異[EXDOld, JPNew, JPOld]",
  "產生各版本中文化檔案[ENNew, FFXIV-TWN]",
];

const regAllHans = /^[\u201C\u201D\u3000-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/u;
const regHans = /[\u201C\u201D\u2026\u3000-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/u;
const regEnglish = /^[A-Za-z\s/-<>\.\"]+/;
const regJPHans = /[\u3000-\u30F6\u4E00-\u9FFF]+/u;
const regKana = /[\u3040-\u30F6]+|[々〆〤]+/u;
const regFullWidth = /[\uFF00–\uFFEF]+/u;
const regHasMark = /[■＄×△□◎♪♥ÄÉ☆]+/u;
const regMark = /^[…！？。"]+$/;

//#endregion

//#region Utils

// format 字串
const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";

// 進度條設定檔
const pgsConfig = (str) => [{ format: format(fmtPath(str)), barsize: 20 }, progress.Presets.shades_classic];
const fmtPath = (str) =>
  str
    .replace(".exd.csv", "")
    .replace("\\quest\\", "\\q\\")
    .replace("\\custom\\", "\\c\\")
    .replace("\\cut_scene\\", "\\cs\\")
    .padEnd(60, " ");

// 讀取使用者輸入內容
const question = (query) => {
  return new Promise((resolve) => rl.question(query, resolve));
};

// 確認資料夾是否存在
const checkFolder = (path) => path && fs.existsSync(path);

// 建立空的資料夾
const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!folder[0] || !checkFolder(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!folder[0] || !checkFolder(folderPath)) fs.mkdirSync(folderPath);
  }
};

// 讀取資料夾下全部檔案
const readFilesPath = (folder) => {
  const fileList = []; // 儲存檔案路徑
  const readPath = (folder) =>
    fs.readdirSync(folder).forEach((item) => {
      const stats = fs.statSync(path.join(folder, item)).isDirectory(); // 判斷是否為資料夾
      if (stats) readPath(path.join(folder, item)); // 遞迴讀取資料夾
      if (!stats) fileList.push(path.join(folder, item)); // 儲存檔案路徑
      if (!stats) bar.increment(); // 進度條更新
    });
  const bar = new progress.SingleBar(...pgsConfig("讀取檔案進度：")); // 進度條設定
  bar.start(fileCount, 0); // 進度條開始
  readPath(folder); // 開始讀取
  bar.stop(); // 進度條結束
  return fileList; // 回傳檔案路徑
};

// 讀取檔案內容並按行分割
const readLines = (file) => {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .replaceAll(/"\r*\n+"/g, `"\n"`) // 整理多種形態的換行符號，統一為 \n
    .replaceAll(/(?<!")(\r+|\n+)|(\r+|\n+)(?!")/g, "") // 排除不必要的換行符號
    .split("\n");
};

// 將過度轉換中文轉回日文
const cht2jp = (file, ENArr) => {
  file.splice(0, 1, "JPNew");
  const JNArr = checkFolder(file.join("\\")) ? readLines(file.join("\\")) : [];
  ENArr.forEach((ENLine, idx) => {
    const ENStrArr = ENLine.split('","');
    const key = ENStrArr[0] + '","';
    let JNStr;
    ENStrArr.forEach((str, y) => {
      if (regKana.test(str) && !JNStr) JNStr = JNArr?.find((line) => line.startsWith(key))?.split('","');
      if (regKana.test(str) && JNStr && str !== JNStr[y]) ENArr[idx] = ENArr[idx].replace(str, JNStr[y]);
    });
  });
  return ENArr;
};

//#endregion

//#region Lobby

// 程式入口處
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
        console.log(folder ? `目標資料夾：[${folder}]` : "請輸入正確的資料夾名稱！");
      }
      await readFilesPath(folder).forEach((file) => hex2txt(file));
      break;
    case 1:
      while (!folder || !checkFolder(folder)) {
        folder = await question("請輸入要執行的資料夾名稱：");
        console.log(folder ? `目標資料夾：[${folder}]` : "請輸入正確的資料夾名稱！");
      }
      await chs2cht(readFilesPath(folder));
      break;
    case 2:
      readFilesPath("JPNew").forEach((file) => old2new(file));
      break;
    case 3:
      readFilesPath("EXD").forEach((file) => mergeOthers(file));
      break;
    case 4:
      readFilesPath("EXD").forEach((file) => changeNamesType(file));
      break;
    case 5:
      readFilesPath("JPNew").forEach((file) => updateJPDictionary(file));
      fs.writeFileSync("./jp2tw.json", JSON.stringify(jpDictionary));
      break;
    case 6:
      readFilesPath("ENNew").forEach((file) => generatorENFile(file));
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
    let newHex = oldHex;
    for (let i = 0; i <= oldHex.replace(/<hex:|>/g, "").length - 6; i += 2) {
      try {
        const hex = oldHex.replace(/<hex:|>/g, "").slice(i, i + 6);
        const char = decodeURIComponent(hex.replace(/[0-9A-F]{2}/g, "%$&"));
        if (!regAllHans.test(char)) continue;
        newHex = newHex.replace(hex, `>${char}<hex:`);
      } catch {
        continue;
      }
    }
    return newHex.replaceAll(/<hex:>/g, "");
  };
  const newLines = sourceLines.map((line) => {
    line = line.replaceAll(/>/g, "03>").replaceAll(//g, "<hex:03>").replaceAll("\uFEFF", "");
    line.match(/<hex:.*?>/g)?.forEach((oldHex) => {
      line = line.replaceAll(oldHex, transformHex(oldHex));
    });
    bar.increment();
    return line;
  });
  newLines.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  fs.writeFileSync(file, "\uFEFF" + newLines.filter((x) => !!x).join("\n"), "utf8");
  bar.stop();
  if (file.includes("_chs.exd")) fs.renameSync(file, file.replace("_chs.exd", "_ja.exd"));
  if (file.includes("_tc.exd")) fs.renameSync(file, file.replace("_tc.exd", "_ja.exd"));
};

const chs2cht = (files) => {
  const bar = new progress.SingleBar(...pgsConfig("中文化轉換進度："));
  bar.start(files.length, 0);
  files.forEach((file) => convertCHT(file, bar));
  bar.stop();
};
const convertCHT = (file, bar) => {
  let content = fs.readFileSync(file, "utf8");
  content = OpenCC.CustomConverter(cnDictionary.prepare)(content);
  content = OpenCC.Converter({ from: "cn", to: "twp" })(content);
  cnDictionary.default.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
  cnDictionary.line.forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
  let fName = file.split("\\");
  fName = fName[fName.length - 1].replace(".exd.csv", "");
  if (cnDictionary[fName]) cnDictionary[fName].forEach((item) => (content = OpenCC.CustomConverter(item)(content)));
  content = cht2jp(file.split("\\"), content.split("\n"));
  fs.writeFileSync(file, content.filter((x) => !!x).join("\n"));
  bar.increment();
};

const old2new = (JPNew) => {
  const EXDNew = JPNew.replace("JPNew", "EXD");
  const EXDEANew = JPNew.replace("JPNew", "EXDEA");
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");
  const ENArr = [];
  const ENEAArr = [];
  const JOArr = fs.existsSync(JPOld) ? readLines(JPOld) : null;
  const EOArr = fs.existsSync(JPOld) ? readLines(EXDOld) : null;

  // 新增判斷：如果目標檔案已存在就跳過
  if (fs.existsSync(EXDNew) && fs.existsSync(EXDEANew)) {
    console.log(`[old2new] 檔案已存在，跳過檔案：${fmtPath(EXDNew)}`);
    return;
  }

  const bar = new progress.SingleBar(...pgsConfig(EXDNew));
  bar.start(readLines(JPNew).length, 0);
  readLines(JPNew).forEach((JNLine) => {
    const idx = JNLine.split('","')[0];
    let JOLine = JOArr?.find((line) => line.indexOf(idx) === 0);
    let EOLine = EOArr?.find((line) => line.indexOf(idx) === 0);
    // 刪除最後一個字元
    JNLine = JNLine?.slice(0, JNLine.length - 1);
    JOLine = JOLine?.slice(0, JOLine.length - 1);
    EOLine = EOLine?.slice(0, EOLine.length - 1);
    const JAStr = JNLine.split('","');
    const JOStr = JOLine?.split('","');
    const EOStr = EOLine?.split('","');
    const oldStr = new Array(JAStr.length);
    const ENStr = JAStr.map((str, i) => {
      if (JNLine === JOLine && EOStr && !regMark.test(EOStr[i]) && !/^(0|0"|")$/.test(EOStr[i]) && regJPHans.test(JNLine)) {
        const regStr = regHans.test(str) || regKana.test(str) || regEnglish.test(str);
        if (regStr && !regMark.test(str) && regHans.test(EOStr[i])) return EOStr[i];
        if (regKana.test(str) && regEnglish.test(EOStr[i])) return EOStr[i];
        if (regMark.test(str) && JPNew.includes("companion")) return EOStr[i];
      }
      if ((regHasMark.test(str) || regMark.test(str)) && EOStr && EOStr[i] && regHans.test(EOStr[i]) && !regMark.test(EOStr[i]))
        return EOStr[i]; // 取代寵物或坐騎說明
      if (JOStr && JAStr[i] && JOStr[i] === JAStr[i] && EOStr && EOStr[i] && regHans.test(EOStr[i]) && !regMark.test(EOStr[i]))
        return EOStr[i];
      const flag = regJPHans.test(str) && !!jpDictionary[str];
      const value = jpDictionary?.[str]?.[JPNew] || jpDictionary?.[str]?.[JPNew.replaceAll("\\", "\\\\")];
      if (flag && value && !regKana.test(value)) return value;
      else if (flag && !regKana.test(jpDictionary[str].value)) return jpDictionary[str].value;
      else {
        if (EOStr && regHans.test(EOStr[i]) && !regMark.test(EOStr[i]) && !/^[0-9]+$/.test(EOStr[i]) && !/^[0-9]+$/.test(str))
          oldStr[i] = EOStr[i];
        if (EXDNew.includes("enpcresident") && EOStr && regHans.test(EOStr[i])) oldStr[i] = EOStr[i];
        return str;
      }
    });
    if (ENStr.length > 1) {
      const ENEAStr = [...ENStr];
      ENArr.push(ENStr.join('","') + '"');
      oldStr.forEach((str, i) => {
        if (str && ENStr[i]?.length) ENEAStr[i] = str;
      });
      ENEAArr.push(ENEAStr.join('","') + '"');
    }
    bar.increment();
  });
  mkdir(EXDNew), mkdir(EXDEANew);
  fs.writeFileSync(EXDNew, ENArr.join("\n"));
  fs.writeFileSync(EXDEANew, ENEAArr.join("\n"));
  bar.stop();
};

const updateJPDictionary = (file) => {
  const JPOld = file.replace("JPNew", "JPOld");
  const EXDOld = file.replace("JPNew", "EXDOld");
  const JNArr = readLines(file);
  const JOArr = fs.existsSync(JPOld) ? readLines(JPOld) : null;
  const EOArr = fs.existsSync(JPOld) ? readLines(EXDOld) : null;
  const log = (k, v) => console.log(`\n${k} ： ${v}`);
  JNArr.forEach((JNLine) => {
    JNLine = JNLine?.slice(0, JNLine.length - 1);
    const JNStr = JNLine.split('","');
    let JOLine = JOArr?.find((line) => line.indexOf(JNStr[0]) === 0);
    let EOLine = EOArr?.find((line) => line.indexOf(JNStr[0]) === 0);
    JOLine = JOLine?.slice(0, JOLine.length - 1);
    EOLine = EOLine?.slice(0, EOLine.length - 1);
    const hans = JNStr.filter((str) => regJPHans.test(str) && !jpDictionary?.[str]?.[file]);
    if (JNLine === JOLine && EOLine && !regKana.test(EOLine)) {
      const EOStr = EOLine.split('","');
      hans?.forEach((str) => {
        const idx = JNStr.indexOf(str);
        if (!str || str === "0" || !EOStr || !EOStr[idx] || EOStr[idx] === "0") return;
        if (!jpDictionary[str] && str.length) (jpDictionary[str] = {}), (jpDictionary[str].value = EOStr[idx]), log(str, EOStr[idx]);
        if (jpDictionary[str] && jpDictionary[str]?.value !== EOStr[idx] && str.length)
          (jpDictionary[str][file] = EOStr[idx]), log(str, EOStr[idx]);
      });
    } else {
      for (let x = 0; x < JOArr?.length; x++) {
        hans?.forEach((str, num) => {
          const y = JOArr[x]
            .slice(0, JOArr[x].length - 1)
            .split('","')
            .indexOf(str);
          if (y <= 0) return;
          hans.splice(num, 1);
          const EOStr = EOArr[x].slice(0, EOArr[x].length - 1).split('","')[y];
          if (!EOStr || EOStr === "0" || regKana.test(EOStr)) return;
          if (!jpDictionary[str] && str.length) (jpDictionary[str] = {}), (jpDictionary[str].value = EOStr), log(str, EOStr);
          if (jpDictionary[str] && jpDictionary[str]?.value !== EOStr && str.length) (jpDictionary[str][file] = EOStr), log(str, EOStr);
        });
        if (hans.length === 0) break;
      }
    }
  });
};

const mergeOthers = (file) => {
  const EXDOth = file.replace("EXD\\", "EXDOth\\");
  const JPNew = file.replace("EXD\\", "JPNew\\");

  if (!fs.existsSync(EXDOth)) return;

  const currentLines = readLines(file);
  const otherLines = readLines(EXDOth);
  const jpLines = fs.existsSync(JPNew) ? readLines(JPNew) : [];

  // 效能優化：使用 Map 建立索引
  const createMap = (lines) => {
    const map = new Map();
    lines.forEach((line) => {
      const id = line.split('","')[0];
      if (id) map.set(id, line);
    });
    return map;
  };

  const otherMap = createMap(otherLines);
  const jpMap = createMap(jpLines);

  const bar = new progress.SingleBar(...pgsConfig(file));
  bar.start(currentLines.length, 0);

  // 智慧判斷函式：判斷是否為「可翻譯的文字內容」
  const isTranslatable = (s) => {
    if (!s || s === "0" || s.toLowerCase() === "true" || s.toLowerCase() === "false") return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return false; // 排除數字 (整數, 浮點, 負數)
    // 必須包含日文假名、漢字、全形符號、特殊圖示或 FFXIV Hex 控制碼
    return regKana.test(s) || regHans.test(s) || regFullWidth.test(s) || regHasMark.test(s) || s.includes("<hex:");
  };

  const newLines = currentLines.map((line) => {
    const id = line.split('","')[0];
    const otherLine = otherMap.get(id);
    const jpLine = jpMap.get(id);

    if (otherLine && line.includes('","')) {
      // 解析儲存格 (去除前後引號後分割)
      const currentCells = line.slice(1, -1).split('","');
      const otherCells = otherLine.slice(1, -1).split('","');
      const jpCells = jpLine ? jpLine.slice(1, -1).split('","') : [];

      let modified = false;
      const updatedCells = currentCells.map((str, x) => {
        const strOth = otherCells[x];
        const strJP = jpCells[x];

        if (strOth === undefined) return str;

        // 如果目前格子不符合文字特徵，直接跳過不處理
        if (!isTranslatable(str)) return str;

        const isUntouchedJp = strJP !== undefined && str === strJP;
        const hasKana = regKana.test(str);
        const isTargetPattern = regFullWidth.test(str) || regHasMark.test(str);

        let shouldReplace = (hasKana || isUntouchedJp || isTargetPattern) && !/^（★.+$/.test(str);

        // 特定檔案例外處理 (如樂譜名稱、寵物名等)
        const fileNameOverrides = ["orchestrion", "racingchocoboname", "title_0", "enpcresident_1000000", "pvpranktransient_0"];
        if (fileNameOverrides.some((name) => file.includes(name))) {
          if (strOth && isTranslatable(strOth)) shouldReplace = true;
        }

        // 最終確認：欲換進來的內容也必須是有效文字，且不能只是純標點符號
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
        return '"' + updatedCells.join('","') + '"';
      }
    }
    bar.increment();
    return line;
  });

  // 移除 BOM 存檔
  fs.writeFileSync(file, newLines.filter((x) => !!x).join("\n"), "utf8");
  bar.stop();
};

const changeNamesType = (file) => {
  const JPNew = file.replace("EXD", "JPNew");
  const ENArr = readLines(file);
  const JNArr = readLines(JPNew);
  const bar = new progress.SingleBar(...pgsConfig(file));
  bar.start(ENArr.length, 0);
  ENArr.forEach((line, idx) => {
    const full = "<hex:022903EB0203>";
    const name = "<hex:022C0DFF07022903EB0203FF02200203>";
    if (line.indexOf(full) > 0 && JNArr[idx].indexOf(name) > 0) line = line.replace(full, name);
    line = line
      .replaceAll(/\s*<hex:022903EB0203>\s*/g, ` ${full} `)
      .replaceAll(/\s*<hex:022C0DFF07022903EB0203FF02200203>\s*/g, ` ${name} `);
    const hexString = line.match(/「[^「」]+「/g) || [];
    hexString.forEach((item) => {
      let t = 0;
      const temp = item.replace(/「/g, (m) => (++t === 2 ? "」" : m));
      line = line.replace(item, temp);
    });
    (ENArr[idx] = line), bar.increment();
  });
  const EXDNew = cht2jp(file.split("\\"), ENArr).join("\n");
  fs.writeFileSync(file, EXDNew);
  bar.stop();
};

const listDifferences = (file) => {
  const JPOld = file.replace("EXD", "JPOld");
  const EXDOld = file.replace("EXD", "EXDOld");
  const JOArr = fs.existsSync(JPOld) ? readLines(JPOld) : [];
  const EOArr = fs.existsSync(EXDOld) ? readLines(EXDOld) : [];
  readLines(file).forEach((EXDLine) => {
    const EXDStr = EXDLine.split('","');
    const index = EXDStr[0] + '"';
    let JOStr = JOArr.find((ele) => ele.indexOf(index) === 0);
    let EOStr = EOArr.find((ele) => ele.indexOf(index) === 0);
    if (JOStr && EOStr) {
      (JOStr = JOStr.split('","')), (EOStr = EOStr.split('","'));
      EXDStr.forEach((str, i) => {
        if (
          regKana.test(str) &&
          JOStr[i] &&
          EOStr[i] &&
          EOStr[i] !== '"' &&
          EOStr[i] !== "0" &&
          EOStr[i] !== '0"' &&
          !regKana.test(EOStr[i])
        ) {
          const diff = Diff.diffChars(str, JOStr[i]);
          if (diff.length !== diffCount) return;
          diff.forEach((part) => {
            const color = part.added ? "green" : part.removed ? "red" : "grey";
            process.stderr.write(part.value[color]);
          });
          console.log("\n===========================");
          console.log(str);
          console.log(JOStr[i]);
          console.log(EOStr[i]);
          console.log("===========================");
        }
      });
    }
  });
};

const generatorENFile = (file) => {
  let EXD = file.replace("ENNew\\", `..\\FFXIV-TWN\\EXDOG\\`);
  EXD = EXD.replace("_en.exd", "_ja.exd");
  const ENEXD = file.replace("ENNew\\", `ENEXD\\`);
  const EPArr = fs.readFileSync(file, "utf8").split("\n");
  const ENArr = fs.readFileSync(EXD, "utf8").split("\n");
  const ENEXDArr = [];
  const bar = new progress.SingleBar(...pgsConfig(ENEXD));
  bar.start(ENArr.length, 0);
  EPArr.forEach((line, idx) => {
    const EXDENStr = [];
    line.split('","').forEach((str, x) => {
      strEXD = ENArr[idx]?.split('","')[x];
      if (regHans.test(strEXD) && !regKana.test(strEXD)) EXDENStr.push(strEXD);
      else EXDENStr.push(str);
    });
    ENEXDArr.push(EXDENStr.join('","'));
    bar.increment();
  });
  mkdir(ENEXD);
  fs.writeFileSync(ENEXD, ENEXDArr.join("\n"));
  bar.stop();
};

//#endregion
