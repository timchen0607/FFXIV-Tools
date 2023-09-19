// ENNew, EXD, EXDEN, EXDOld, JPNew, JPOld
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const OpenCC = require("opencc-js");
const lib = require("./library");
const dic = JSON.parse(fs.readFileSync("./dict.json", "utf8"));
const tranData = require("./tranData");
require("colors");
const Diff = require("diff");
const progress = require("cli-progress");
const regAllHans =
  /^[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/u;
const regHans =
  /[\u201C\u201D\u2026\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/u;
const regEnglish = /^[A-Za-z\s/-<>\.\"]+/;
const regJPHans = /[一-龠]+|[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;
const regKana = /[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;
const regMark = /^[…！？。"]+$/;

//#region OpanAI

const OpenAI = require("openai");
// const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const openai = new OpenAI({ apiKey: "" });

const promptTemp = [
  "我希望你擔任日文翻譯者。請參考我提供的單字把句子翻譯成繁體中文，我希望你用符合台灣口語的單字和句型來改善翻譯的內容。",
  "「jp」翻譯成「tw」、",
];

//#endregion

// 模組列表
const options = {
  0: "將 Hex 編碼轉換為文字[EXD]",
  1: "將簡體中文轉換為正體中文[EXD]",
  2: "版本更新[JPNew,JPOld,EXDOld]",
  3: "字典更新[JPNew,JPOld,EXDOld]",
  4: "整合他人版本[EXD,EXDOth]",
  5: "調整玩家姓名顯示模式[EXD,JPNew]",
  6: "列出版本細微差異[EXD,JPOld,EXDOld]",
  7: "產生各版本中文化檔案[ENNew,FFXIV-TWN]",
  8: "產生翻譯字典[dict]",
  9: "ChatGPT API 翻譯[EXD, EXDGPT]",
};
// 檔案數量
const fileLength = 6365;
// 對齊填充寬度
const pad = 60;
// 差異字數長度
const diffCount = 15;
// format 字串
const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";
const fmtPath = (str) =>
  str
    .replace(".exd.csv", "")
    .replace("\\quest\\", "\\q\\")
    .replace("\\custom\\", "\\c\\")
    .replace("\\cut_scene\\", "\\cs\\")
    .padEnd(pad, " ");
// 進度條設定檔
const pgs = (str) => [
  { format: format(fmtPath(str)), barsize: 20 },
  progress.Presets.shades_classic,
];
// 排除特定字元
const excludeChar = (str) => {
  return str !== "True" && str !== 'True"' && str !== "False" && str !== 'False"' && str.length > 2;
};
const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!fs.existsSync(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
};
const getArrData = (path) => fs.readFileSync(path, "utf8").split("\n");

// 程式入口處
(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("========================================");
  for (const [idx, opt] of Object.entries(options)) {
    console.log(`${parseInt(idx)}. ${opt}`);
  }
  console.log("========================================");
  await rl.question("要執行哪個模組呢?", async (chosen) => {
    if (options[chosen]) console.log("開始執行：" + options[chosen]);
    switch (chosen) {
      case "0":
        readFiles("EXD").forEach((file) => hex2txt(file));
        break;
      case "1":
        const bar = new progress.SingleBar(
          { format: format("轉換進度："), barsize: 20 },
          progress.Presets.shades_classic,
        );
        bar.start(fileLength, 0);
        readFiles("EXD").forEach((file) => chs2cht(file, bar));
        bar.stop();
        break;
      case "2":
        readFiles("JPNew").forEach((file) => old2new(file));
        break;
      case "3":
        readFiles("JPNew").forEach((file) => updateDict(file));
        fs.writeFileSync("./dict.json", JSON.stringify(dic));
        break;
      case "4":
        readFiles("EXD").forEach((file) => integrate(file));
        break;
      case "5":
        readFiles("EXD").forEach((file) => namesType(file));
        break;
      case "6":
        readFiles("EXD").forEach((file) => charCompare(file));
        break;
      case "7":
        // readFiles("../FFXIV-TWN/EXDEA").forEach((file) => generatorJAEXD(file));
        readFiles("ENNew").forEach((file) => generatorENEXD(file));
        break;
      case "8":
        generatorWordFile();
        saveTransData();
        readFiles("EXD").forEach((file) => generatorPrompt(file));
        saveTransData();
        break;
      case "9":
        await callGPT();
        await readFiles("EXD").forEach((file) => gptTranslate(file));
        break;
      default:
        rl.close();
    }
    if (options[chosen]) console.log(options[chosen] + "執行完畢！");
    rl.close();
  });
  rl.on("close", function () {
    console.log("程式執行結束~ Bye Bye!!!");
    process.exit();
  });
})();

// 讀取資料夾下全部檔案
const readFiles = (dir) => {
  const fileList = [];
  const readPath = (dir) => {
    fs.readdirSync(dir).forEach((item) => {
      const fullPath = path.join(dir, item);
      const stats = fs.statSync(fullPath).isDirectory();
      if (stats) readPath(fullPath);
      else {
        bar.increment();
        fileList.push(fullPath);
      }
    });
  };
  const bar = new progress.SingleBar(
    { format: format("讀取所有檔案："), barsize: 20 },
    progress.Presets.shades_classic,
  );
  bar.start(fileLength, 0);
  readPath("./" + dir);
  bar.stop();
  return fileList;
};

// 0: "將 Hex 編碼轉換為文字[EXD]"
const hex2txt = (file) => {
  let convert = false;
  const content = fs
    .readFileSync(file, "utf8")
    .replace(/"\r\n"|"\n"/g, '"QA荒987唐DC"')
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/\r|\n/g, "")
    .replace(/"QA荒987唐DC"/g, '"\n"')
    .split("\n");
  const bar = new progress.SingleBar(...pgs(file));
  bar.start(content.length, 0);
  content.forEach((line, index) => {
    line = line.replace(/>/g, "03>").replace(//g, "<hex:03>");
    let hexArr = line.match(/<hex:.*?>/g);
    if (hexArr)
      hexArr.forEach((oldHex) => {
        let hexStr = (newHex = oldHex);
        hexStr = hexStr.replace(/<hex:|>/g, "");
        for (let i = 0; i <= hexStr.length - 6; i += 2) {
          const hex = hexStr.slice(i, i + 6);
          try {
            const str = decodeURIComponent(hex.replace(/\s+/g, "").replace(/[0-9A-F]{2}/g, "%$&"));
            if (!regAllHans.test(str)) continue;
            newHex = newHex.replace(hex, `>${str}<hex:`);
          } catch {
            continue;
          }
        }
        newHex = newHex.replace(/<hex:>/g, "");
        if (oldHex !== newHex) convert = true;
        line = line.replace(oldHex, newHex);
      });
    content[index] = line;
    bar.increment();
  });
  content.sort((a, b) => {
    const x = parseInt(a.split(",")[0].slice(1, a.split(",")[0].length - 1));
    const y = parseInt(b.split(",")[0].slice(1, b.split(",")[0].length - 1));
    return x - y;
  });
  fs.writeFileSync(file, content.join("\n"));
  bar.stop();
  if (convert) hex2txt(file);
  else {
    let newFile = file.replace("_chs.exd", "_ja.exd");
    // newFile = newFile.replace("_en.exd", "_ja.exd");
    fs.renameSync(file, newFile);
  }
};

// 1: "將簡體中文轉換為正體中文[EXD]"
const chs2cht = (file, bar) => {
  let text = fs.readFileSync(file, "utf8");
  text = OpenCC.CustomConverter(lib.prepare)(text);
  text = OpenCC.Converter({ from: "cn", to: "twp" })(text);
  lib.default.forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  let fName = file.split("\\");
  fName = fName[fName.length - 1].replace(".exd.csv", "");
  if (lib[fName]) lib[fName].forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  text = cht2jp(file, text.split("\n"));
  fs.writeFileSync(file, text);
  bar.increment();
};
// 將過度轉換中文轉回日文
const cht2jp = (EXD, ENArr) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const JNArr = fs.existsSync(JPNew) ? getArrData(JPNew) : [];
  ENArr.forEach((ENLine, idx) => {
    const JNStr = JNArr[idx]?.split('","');
    if (!JNStr) return;
    ENLine.split('","').forEach((str, y) => {
      if (regKana.test(str) && str !== JNStr[y]) ENArr[idx] = ENArr[idx].replace(str, JNStr[y]);
    });
  });
  return ENArr.join("\n");
};

// 2: "版本更新[JPNew,JPOld,EXDOld]"
const old2new = (JPNew) => {
  const EXDNew = JPNew.replace("JPNew", "EXD");
  const EXDEANew = JPNew.replace("JPNew", "EXDEA");
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");
  const ENArr = [];
  const ENEAArr = [];
  const JOArr = fs.existsSync(JPOld) ? getArrData(JPOld) : null;
  const EOArr = fs.existsSync(JPOld) ? getArrData(EXDOld) : null;

  const bar = new progress.SingleBar(...pgs(EXDNew));
  bar.start(getArrData(JPNew).length, 0);
  getArrData(JPNew).forEach((JNLine, index) => {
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
      if (JNLine === JOLine && EOStr && !regMark.test(EOStr[i])) {
        const regStr = regHans.test(str) || regKana.test(str) || regEnglish.test(str);
        if (regStr && !regMark.test(str) && regHans.test(EOStr[i])) return EOStr[i];
        if (regKana.test(str) && regEnglish.test(EOStr[i])) return EOStr[i];
        if (regMark.test(str) && JPNew.includes("companion")) return EOStr[i];
      }
      if (
        (/^[♪♥ÄÉ◎☆]+/.test(str) || regMark.test(str)) &&
        EOStr &&
        EOStr[i] &&
        regHans.test(EOStr[i]) &&
        !regMark.test(EOStr[i])
      )
        return EOStr[i]; // 取代寵物或坐騎說明
      if (
        JOStr &&
        JOStr[i] === JAStr[i] &&
        EOStr &&
        EOStr[i] &&
        regHans.test(EOStr[i]) &&
        !regMark.test(EOStr[i])
      )
        return EOStr[i];
      const flag = regJPHans.test(str) && dic[str];
      if (flag && dic[str][JPNew] && !regKana.test(dic[str][JPNew])) return dic[str][JPNew];
      else if (flag && !regKana.test(dic[str].value)) return dic[str].value;
      else {
        if (
          EOStr &&
          regHans.test(EOStr[i]) &&
          !regMark.test(EOStr[i]) &&
          !/^[0-9]+$/.test(EOStr[i]) &&
          !/^[0-9]+$/.test(str)
        )
          oldStr[i] = EOStr[i];
        if (EXDNew.includes("enpcresident") && EOStr && regHans.test(EOStr[i]))
          oldStr[i] = EOStr[i];
        return str;
      }
    });
    if (ENStr.length > 1) {
      const ENEAStr = [...ENStr];
      ENArr.push(ENStr.join('","') + '"');
      oldStr.forEach((str, i) => {
        if (str && ENStr[i]) ENEAStr[i] = str;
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

// 3: "字典更新[JPNew,JPOld,EXDOld]"
const updateDict = (JPNew) => {
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");
  const JNArr = getArrData(JPNew);
  const JOArr = fs.existsSync(JPOld) ? getArrData(JPOld) : null;
  const EOArr = fs.existsSync(JPOld) ? getArrData(EXDOld) : null;
  const log = (k, v) => console.log(`\n${k} ： ${v}`);
  JNArr.forEach((JNLine) => {
    JNLine = JNLine?.slice(0, JNLine.length - 1);
    const JNStr = JNLine.split('","');
    let JOLine = JOArr?.find((line) => line.indexOf(JNStr[0]) === 0);
    let EOLine = EOArr?.find((line) => line.indexOf(JNStr[0]) === 0);
    JOLine = JOLine?.slice(0, JOLine.length - 1);
    EOLine = EOLine?.slice(0, EOLine.length - 1);
    const hans = JNStr.filter((str) => regJPHans.test(str) && !dic[str]);
    if (JNLine === JOLine && !regKana.test(EOLine)) {
      const EOStr = EOLine?.split('","');
      hans?.forEach((str) => {
        const idx = JNStr.indexOf(str);
        if (!str || !EOStr || !EOStr[idx]) return;
        if (!dic[str]) (dic[str] = {}), (dic[str].value = EOStr[idx]), log(str, EOStr[idx]);
        if (dic[str].value !== EOStr[idx]) (dic[str][JPNew] = EOStr[idx]), log(str, EOStr[idx]);
      });
    } else {
      for (let x = 0; x < JOArr?.length; x++) {
        hans?.forEach((str, num) => {
          const y = JOArr[x].split('","').indexOf(str);
          if (y <= 0) return;
          hans.splice(num, 1);
          const EOStr = EOArr[x].split('","')[y];
          if (!EOStr || regKana.test(EOStr)) return;
          if (!dic[str]) (dic[str] = {}), (dic[str].value = EOStr), log(str, EOStr);
          if (dic[str].value !== EOStr) (dic[str][JPNew] = EOStr), log(str, EOStr);
        });
        if (hans.length === 0) break;
      }
    }
  });
};

// 4: "整合他人版本[EXD,EXDOth]"
const integrate = (EXD) => {
  const EXDOld = EXD.replace("EXD\\", "EXDOth\\");
  const ENArr = getArrData(EXD);
  const EOArr = getArrData(EXDOld);
  const bar = new progress.SingleBar(...pgs(EXD));
  bar.start(ENArr.length, 0);
  ENArr.forEach((line, idx) => {
    line.split('","').forEach((str, x) => {
      strOld = EOArr[idx]?.split('","')[x];
      if (
        regKana.test(str) &&
        !regKana.test(strOld) &&
        !/^[…！？。"]+$/.test(strOld) &&
        strOld !== "0" &&
        strOld !== '0"' &&
        strOld !== '"' &&
        strOld
      )
        line = line.replace(str, strOld);
    });
    ENArr[idx] = line;
    bar.increment();
  });
  fs.writeFileSync(EXD, ENArr.join("\n"));
  bar.stop();
};

// 5: "調整玩家姓名顯示模式[EXD,JPNew]"
const namesType = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const ENArr = getArrData(EXD);
  const JNArr = getArrData(JPNew);
  const bar = new progress.SingleBar(...pgs(EXD));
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
  text = cht2jp(EXD, ENArr);
  fs.writeFileSync(EXD, text);
  bar.stop();
};

// 6: "列出版本細微差異[EXD,JPOld,EXDOld]"
const charCompare = (EXD) => {
  const JPOld = EXD.replace("EXD", "JPOld");
  const EXDOld = EXD.replace("EXD", "EXDOld");
  const JOArr = fs.existsSync(JPOld) ? getArrData(JPOld) : [];
  const EOArr = fs.existsSync(EXDOld) ? getArrData(EXDOld) : [];
  getArrData(EXD).forEach((EXDLine) => {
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

// 7: "產生各版本中文化檔案[ENNew,FFXIV-TWN]"
const generatorJAEXD = (path) => {
  const JAEXDOG = path.replace("..\\FFXIV-TWN\\EXDEA", "JAEXDOG");
  const EXD = fs.readFileSync(path, "utf8");
  const bar = new progress.SingleBar(...pgs(JAEXDOG));
  bar.start(1, 0), mkdir(JAEXDOG);
  fs.writeFileSync(JAEXDOG, EXD.replaceAll("艾奧傑亞", "艾歐澤亞"));
  bar.increment(), bar.stop();
};
const generatorENEXD = (ENPath) => {
  let EXD = ENPath.replace("ENNew\\", "..\\FFXIV-TWN\\EXDEA\\");
  EXD = EXD.replace("_en.exd", "_ja.exd");
  const ENEXD = ENPath.replace("ENNew\\", "ENEXD\\");
  // const ENEXDOG = ENPath.replace("ENNew\\", "ENEXDOG\\");
  const EPArr = fs.readFileSync(ENPath, "utf8").split("\n");
  const ENArr = fs.readFileSync(EXD, "utf8").split("\n");
  const ENEXDArr = [];
  const bar = new progress.SingleBar(...pgs(ENEXD));
  bar.start(ENArr.length, 0);
  EPArr.forEach((line, idx) => {
    const EXDENStr = [];
    line.split('","').forEach((str, x) => {
      strEXD = ENArr[idx].split('","')[x];
      if (regHans.test(strEXD) && !regKana.test(strEXD)) EXDENStr.push(strEXD);
      else EXDENStr.push(str);
    });
    ENEXDArr.push(EXDENStr.join('","'));
    bar.increment();
  });
  mkdir(ENEXD);
  // mkdir(ENEXDOG);
  fs.writeFileSync(
    ENEXD,
    ENEXDArr.join("\n").replaceAll(
      '"6","https://na.finalfantasyxiv.com/lodestone/playguide/?utm_source=game&utm_medium=main_menu&utm_campaign=playguide"',
      '"6","https://forms.gle/ipnKKou4FKV1hJ1e8"',
    ),
  );
  // fs.writeFileSync(
  //   ENEXDOG,
  //   ENEXDArr.join("\n").replaceAll("艾奧傑亞", "艾歐澤亞")
  // );
  bar.stop();
};

// 8: "產生翻譯字典[dict]"
const saveTransData = () => {
  const result = [
    "exports.jpWords =" + JSON.stringify(tranData?.jpWords || []) + ";",
    "exports.twWords =" + JSON.stringify(tranData?.twWords || []) + ";",
    "exports.messages =" + JSON.stringify(tranData?.messages || {}) + ";",
    "exports.response =" + JSON.stringify(tranData?.response || {}) + ";",
  ];
  fs.writeFileSync("./tranData.js", result.join("\n"));
};
const generatorWordFile = () => {
  const jpWords = [];
  const twWords = [];
  const keys = Object.keys(dic);
  keys.forEach((key) => {
    if (key.length < 2 || dic[key].value.length < 2) return;
    if (key.length > 10 || dic[key].value.length > 10) return;
    if (key === dic[key].value || regEnglish.test(dic[key].value)) return;
    jpWords.push(key);
    twWords.push(dic[key].value);
  });
  tranData.jpWords = jpWords;
  tranData.twWords = twWords;
};
const generatorPrompt = (EXD) => {
  // const fileList = ["quest", "custom", "cut_scene"];
  const fileList = ["quest"];
  if (!fileList.some((file) => EXD.includes(file))) return;
  const EXDArr = getArrData(EXD);
  EXDArr.forEach((line) => {
    line = line.slice(1, line.length - 1);
    line.split('","').forEach((str) => {
      if (!regKana.test(str)) return;
      const newStr = str.replace(/<hex:02100103>/g, "");
      if (newStr.includes("<hex:")) return;
      // 篩選出有在 newStr 裡面的 dic key
      let wordList = tranData.jpWords.filter((word) => newStr.includes(word));
      wordList.sort((a, b) => b.length - a.length);
      // 篩選出該key 被其他key包含的情況
      wordList = wordList.filter((word) => !wordList.some((w) => w !== word && w.includes(word)));
      const tranList = wordList.map((word) =>
        promptTemp[1].replace("jp", word).replace("tw", dic[word].value),
      );
      if (tranList.length > 0) tranList.unshift("單字翻譯如下：");
      const prompt = [promptTemp[0], ...tranList].join("");
      tranData.messages[newStr] = [];
      tranData.messages[newStr].push({ role: "system", content: prompt });
      tranData.messages[newStr].push({ role: "user", content: newStr });
      console.log("system：", prompt);
      console.log("user：", newStr);
      console.log("========================================");
    });
  });
};

// 9: "ChatGPT API 翻譯[EXD, EXDGPT]"
delay = (time) => new Promise((res) => setTimeout(res, time));
const callGPT = async () => {
  const object = {
    model: "gpt-4-0613",
    messages: null,
    temperature: 0,
    max_tokens: 256,
    top_p: 1,
    frequency_penalty: 0,
    presence_penalty: 0,
  };

  for (const [key, value] of Object.entries(tranData.messages)) {
    if (key.length > 30) object.model = "gpt-4-0613";
    else object.model = "gpt-3.5-turbo";
    object.messages = value;
    const response = await openai.chat.completions.create(object);
    tranData.response[key] = response.choices[0].message.content;
    await console.log("JP：", key);
    await console.log("TW：", tranData.response[key]);
    await console.log("========================================");
    await delete tranData.messages[key];
    saveTransData();
    await delay(1000);
  }
};
const gptTranslate = (EXD) => {
  const EXDGPT = EXD.replace("EXD", "EXDGPT");
  const EXDArr = getArrData(EXD);

  const bar = new progress.SingleBar(...pgs(EXDGPT));
  bar.start(getArrData(EXD).length, 0);
  const GPTArr = EXDArr.map((line) => {
    line = line.slice(1, line.length - 1);
    const newLine = line.split('","').map((str) => {
      const newStr = str.replace(/<hex:02100103>/g, "");
      if (tranData.response[newStr]) {
        let response = tranData.response[newStr];
        // 請在每個句點/驚嘆號/問號後方補上字串<hex:02100103>，除了最後一個句點/驚嘆號/問號
        response = response.replace(/([。！？])/g, "$1<hex:02100103>");
        response = response.replace(/<hex:02100103>$/, "");
        return response;
      }
      return str;
    });
    bar.increment();
    if (newLine.length > 0 && newLine[0]) return '"' + newLine.join('","') + '"';
    else return line;
  });
  mkdir(EXDGPT);
  fs.writeFileSync(EXDGPT, GPTArr.join("\n"));
  bar.stop();
};
