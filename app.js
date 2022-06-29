// ENNew, EXD, EXDEN, EXDOld, JPNew, JPOld
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const OpenCC = require("opencc-js");
const lib = require("./lib");
require("colors");
const Diff = require("diff");
const progress = require("cli-progress");
const interface = { input: process.stdin, output: process.stdout };
const regAllHans =
  /^[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+$/;
const regHans =
  /[\u201C\u201D\u3000-\u303f\u3040-\u30ff\u3400-\u4DBF\u4E00-\u9FFF\uff00-\uff9f]+/;
const regJPHans = /[一-龠]+|[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;
const regKana = /[ぁ-ゔ]+|[ァ-ヴー]+|[々〆〤]+/u;

// 模組列表
const options = {
  0: "將 Hex 編碼轉換為文字[EXD]",
  1: "將簡體中文轉換為正體中文[EXD]",
  2: "調整玩家姓名顯示模式[EXD,JPNew]",
  3: "版本更新（嚴格模式）[JPNew,JPOld,EXDOld]",
  4: "版本更新（無視差異）[JPNew,JPOld,EXDOld]",
  5: "整合他人版本[EXD,EXDOth]",
  6: "Hex 編碼自動驗證（未開發）",
  7: "產生各版本中文化檔案[ENNew,FFXIV-TWN]",
  8: "恢復日文錯誤轉換[EXD,JPNew]",
  9: "偵測有無編碼錯誤[EXD]",
  10: "版本差異（全部）[EXD,JPOld,EXDOld]",
  11: "版本差異（技能）[EXD,JPOld,EXDOld]",
  21: "循環測試用",
  22: "單項測試用",
};
// 檔案數量
const fileLength = 6069;
// 對齊填充寬度
const pad = 75;
// format 字串
const format = (str) => str + "{bar}｜{percentage}%｜{value}/{total}";

const chooseModule = () => {
  const rl = readline.createInterface(interface);
  console.log("========================================");
  for (const [idx, opt] of Object.entries(options)) {
    console.log(`${parseInt(idx)}. ${opt}`);
  }
  console.log("========================================");
  rl.question("要執行哪個模組呢?", (chosen) => {
    if (options[chosen]) console.log("開始執行：" + options[chosen]);
    switch (chosen) {
      case "0":
        readFiles("EXD").forEach((file) => hex2txt(file));
        break;
      case "1":
        const bar = new progress.SingleBar(
          { format: format("轉換進度：") },
          progress.Presets.shades_classic
        );
        bar.start(fileLength, 0);
        readFiles("EXD").forEach((file) => chs2cht(file, bar));
        bar.stop();
        break;
      case "2":
        readFiles("EXD").forEach((file) => namesType(file));
        break;
      case "3":
        readFiles("JPNew").forEach((file) => old2new(file));
        break;
      case "4":
        readFiles("JPNew").forEach((file) => old2new(file, false));
        break;
      case "5":
        readFiles("EXD").forEach((file) => integrate(file));
        break;
      case "6":
        readFiles("EXD").forEach((file) => hexClac(file));
        break;
      case "7":
        readFiles("../FFXIV-TWN/EXD").forEach((file) => produceJaVer(file));
        readFiles("ENNew").forEach(
          (file) => (hex2txt(file), produceEnVer(file))
        );
        break;
      case "8":
        readFiles("EXD").forEach((file) => cht2jp(file));
        break;
      case "9":
        readFiles("EXD").forEach((file) => hexCheck(file));
        break;
      case "10":
        readFiles("EXD").forEach((file) => charCompare(file, 5));
        break;
      case "11":
        charCompare("./EXD/actiontransient_0_ja.exd.csv", 5);
        // charCompare("./EXD/traittransient_0_ja.exd.csv", 5);
        break;
      case "21":
        readFiles("ENNew").forEach((file) => other(file));
        break;
      case "22":
        other2();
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
};
// 程式入口處
chooseModule();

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
    { format: format("讀取所有檔案：") },
    progress.Presets.shades_classic
  );
  bar.start(fileLength, 0);
  readPath("./" + dir);
  bar.stop();
  return fileList;
};

// 將 Hex 轉換成文字
const hex2txt = (file) => {
  let convert = false;
  const content = fs
    .readFileSync(file, "utf8")
    .replace(/"\r\n"|"\n"/g, '"QA荒987唐DC"')
    .replace(/\r\n|\n/g, "")
    .replace(/"QA荒987唐DC"/g, '"\n"')
    .split("\n");
  const bar = new progress.SingleBar(
    { format: format(file.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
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
            const str = decodeURIComponent(
              hex.replace(/\s+/g, "").replace(/[0-9A-F]{2}/g, "%$&")
            );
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

// 將簡體中文轉換成正體中文
const chs2cht = (file, bar) => {
  let text = fs.readFileSync(file, "utf8");
  text = OpenCC.CustomConverter(lib.prepare)(text);
  text = OpenCC.Converter({ from: "cn", to: "twp" })(text);
  lib.default.forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  let fName = file.split("\\");
  fName = fName[fName.length - 1].replace(".exd.csv", "");
  if (lib[fName])
    lib[fName].forEach((item) => (text = OpenCC.CustomConverter(item)(text)));
  fs.writeFileSync(file, text);
  bar.increment();
};

// 調整主角名稱顯示方式
const namesType = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.readFileSync(JPNew, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((line, idx) => {
    const full = "<hex:022903EB0203>";
    const name = "<hex:022C0DFF07022903EB0203FF02200203>";
    if (line.indexOf(full) > 0 && JPNewArr[idx].indexOf(name) > 0)
      line = line.replace(full, name);
    line = line
      .replaceAll(/\s*<hex:022903EB0203>\s*/g, ` ${full} `)
      .replaceAll(/\s*<hex:022C0DFF07022903EB0203FF02200203>\s*/g, ` ${name} `);
    EXDArr[idx] = line;
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 將舊版本更新至新版本
const old2new = (JPNew, strict = true) => {
  const JPOld = JPNew.replace("JPNew", "JPOld");
  const EXDOld = JPNew.replace("JPNew", "EXDOld");
  const EXD = JPNew.replace("JPNew", "EXD");
  const JPNewArr = fs.readFileSync(JPNew, "utf8").split("\n");
  const JPOldArr = fs.existsSync(JPOld)
    ? fs.readFileSync(JPOld, "utf8").split("\n")
    : [];
  const EXDOldArr = fs.existsSync(EXDOld)
    ? fs.readFileSync(EXDOld, "utf8").split("\n")
    : [];
  let EXDArr = [];
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(JPNewArr.length, 0);
  JPNewArr.forEach((JPNewLine) => {
    const EXDStr = [];
    const index = JPNewLine.split(",")[0];
    const JPOldLine = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    const EXDOldLine = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    const JPOldStr = JPOldLine ? JPOldLine.split('","') : null;
    const EXDOldStr = EXDOldLine ? EXDOldLine.split('","') : null;
    if (
      !regKana.test(EXDOldLine) &&
      regHans.test(EXDOldLine) &&
      JPNewLine === JPOldLine
    )
      EXDStr.push(EXDOldLine);
    else if (strict) {
      JPNewLine.split('","').forEach((str, i) => {
        if (!regJPHans.test(str) || str === '"') EXDStr.push(str);
        else if (
          JPOldStr &&
          EXDOldStr &&
          str === JPOldStr[i] &&
          EXDOldStr[i].length > 0 &&
          !regKana.test(EXDOldStr[i])
        )
          EXDStr.push(EXDOldStr[i]);
        else {
          let [x, y] = [-1, -1];
          JPOldArr.forEach((ele, num) => {
            let [a, b] = [-1, -1];
            if (x === -1 && y === -1) a = ele.indexOf(str) >= 0 ? num : a;
            if (a > -1 && b < 0) b = ele.split('","').indexOf(str) || -1;
            if (
              a > -1 &&
              b > -1 &&
              EXDOldArr[a].split('","')[b].length > 0 &&
              !regKana.test(EXDOldArr[a].split('","')[b])
            )
              [x, y] = [a, b];
          });
          if (x > -1 && y > -1) EXDStr.push(EXDOldArr[x].split('","')[y]);
          else EXDStr.push(str);
        }
      });
    } else {
      JPNewLine.split('","').forEach((str, i) => {
        if (!regJPHans.test(str) || str === '"' || !EXDOldStr) EXDStr.push(str);
        else if (!EXDOldStr[i] || EXDOldStr[i] === '"') EXDStr.push(str);
        else EXDStr.push(EXDOldStr[i]);
      });
    }
    EXDArr.push(EXDStr.join('","'));
    bar.increment();
  });
  const folder = EXD.split("\\");
  let folderPath = folder[0] + "\\";
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
  if (!fs.existsSync("EXD")) fs.mkdirSync("EXD");
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 整合他人翻譯內容
const integrate = (EXD) => {
  const EXDOld = EXD.replace("EXD\\", "EXDOth\\");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDOldArr = fs.readFileSync(EXDOld, "utf8").split("\n");
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((line, idx) => {
    let newLine = line;
    line.split('","').forEach((str, x) => {
      strOld = EXDOldArr[idx] ? EXDOldArr[idx].split('","')[x] : null;
      if (
        regKana.test(str) &&
        !regKana.test(strOld) &&
        strOld !== '"' &&
        strOld
      )
        newLine = newLine.replace(str, strOld);
    });
    EXDArr[idx] = newLine;
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 自動計算hex
const hexClac = (file) => {
  let lines = fs.readFileSync(file, "utf8").split("\n");
  const count = [0, 0];
  lines.forEach((line, idx) => {
    const hexString = line.match(/<hex:0208.*\>.+\<.*FF.+03>/g) || [];
    // if (hexString.length > 0) console.log(hexString);
    hexString.forEach((str) => {
      let newStr = str.replaceAll("<hex:", "").replaceAll(">", "");
      [...newStr].forEach((char) => {
        if (!/[A-F0-9]/.test(char)) {
          const newChar = encodeURIComponent(char).replaceAll("%", "");
          newStr = newStr.replaceAll(char, newChar);
        }
      });
      const hexArr = [];
      let hexLv = -1;
      let hexNo = new Array(6).fill(0);
      const newArr = newStr.match(/.{1,2}/g);
      newArr.forEach((hex, i) => {
        const prev = newArr[i - 1];
        const next = newArr[i + 1];
        // 第二個 FF 時，將 hexLv 返回一層，與前個 FF 同層
        if (hex === "FF" && hexLv % 2 !== 0) hexLv--;
        // 遇到 02 或 FF 時，新增一層
        const flag = [[hex === "FF"]];
        flag[1] = [hex === "02", newArr[i - 2] !== "02" || hexLv % 2 !== 0];
        flag[1].push(...[prev !== "FF", prev !== "E8", prev !== "02"]);
        if (flag[0].indexOf(false) === -1 || flag[1].indexOf(false) === -1)
          hexLv++, hexNo[hexLv]++;
        // 遇到斷點，返回一層
        const flag2 = [hex === "EB"];
        flag2[1] = hex === "E8" && next === "02";
        flag2[2] = hex === "E9" && next === "08";
        if (flag2.indexOf(true) !== -1 && hexLv % 2 !== 0)
          (hexNo[hexLv] = 0), hexLv--;
        // 遇到 03 結尾，返回一層
        let flag3 = [hex === "03", prev !== "FF", prev !== "E8", prev !== "EB"];
        // flag3.push(prev !== "02" || newArr[i - 2] !== "E8");
        let flag4 = newArr[i - 2] !== "02" || newArr[i - 3] === "02";
        flag4 = flag4 || newArr[i - 3] === "E8";
        flag4 = flag4 || (newArr[i - 2] === "02" && newArr[i - 4] === "02");
        if (flag3.indexOf(false) === -1 && flag4) (hexNo[hexLv] = 0), hexLv--;
        if (i === newArr.length - 1) (hexNo[hexLv] = 0), hexLv--;

        if (flag3.indexOf(false) === -1 && flag4 && hexLv === 0)
          (hexLv = 0), (hexNo = new Array(6).fill(0));
        // console.log(hexNo, hexLv, hex);

        hexArr.forEach((arr) => {
          const subArr = [...arr[0]].map((str) => Number(str));
          const len = subArr.filter((x, j) => x !== 0 && x !== hexNo[j]).length;
          if (len === 0 && !arr[2]) arr[1] += hex;
          if (hexLv + 1 < subArr.filter((x) => x > 0).length) arr[2] = true;
        });
        if (flag[0].indexOf(false) === -1 || flag[1].indexOf(false) === -1)
          hexArr.push([hexNo.join(""), hex]);
        // console.log(hexLv, hex, JSON.stringify(hexArr));
      });
      hexArr.forEach((item) => {
        let type = item[1].slice(0, 2);
        let newItem = item[1].split("");
        const len10 = item[1].length / 2;
        if (type === "03") {
          const len16 = (len10 - 2).toString(16).padStart(2, "0").toUpperCase();
          newItem[4] = len16.substring(0, 1);
          newItem[5] = len16.substring(1, 2);
        }
        if (type === "FF") {
          const len16 = (len10 - 1).toString(16).padStart(2, "0").toUpperCase();
          newItem[2] = len16.substring(0, 1);
          newItem[3] = len16.substring(1, 2);
        }
        newItem = newItem.join("");
        if (newItem !== item[1]) {
          count[1]++;
          console.log(newStr);
          console.log("ORG：" + item[1]);
          console.log("NEW：" + newItem);
          console.log("========================================");
        } else count[0]++;
      });
      // lines[idx] = lines[idx].replace(str, "<hex:" + newStr + ">");
      // fs.writeFileSync(file, lines.join("\n"));
    });
  });
  console.log("O：" + count[0]);
  console.log("X：" + count[1]);
};

// 自動產生多版本
const mkdir = (path) => {
  const folder = path.split("\\");
  let folderPath = folder[0] + "\\";
  if (!fs.existsSync(folder[0])) fs.mkdirSync(folder[0]);
  for (var idx = 1; idx < folder.length - 1; idx++) {
    folderPath += folder[idx] + "\\";
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath);
  }
};
const produceJaVer = (path) => {
  const newPath = path.replace("..\\FFXIV-TWN\\EXD", "TW");
  const newPathOG = path.replace("..\\FFXIV-TWN\\EXD", "TW[OG]");
  const EXD = fs.readFileSync(path, "utf8");
  const bar = new progress.SingleBar(
    { format: format(newPath.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(3, 0);
  mkdir(newPath), mkdir(newPathOG), bar.increment();
  fs.writeFileSync(newPath, EXD), bar.increment();
  fs.writeFileSync(newPathOG, EXD.replaceAll("艾奧傑亞", "艾歐澤亞"));
  bar.increment();
  bar.stop();
};
const produceEnVer = (ENNew) => {
  const EXD = ENNew.replace("ENNew\\", "..\\FFXIV-TWN\\EXD\\").replace(
    "_en.exd",
    "_ja.exd"
  );
  const newPath = ENNew.replace("ENNew\\", "TW[EN]\\");
  const newPathOG = ENNew.replace("ENNew\\", "TW[ENOG]\\");
  const ENNewArr = fs.readFileSync(ENNew, "utf8").split("\n");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const EXDENArr = [];
  const bar = new progress.SingleBar(
    { format: format(newPath.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  ENNewArr.forEach((line, idx) => {
    const EXDENStr = [];
    line.split('","').forEach((str, x) => {
      strEXD = EXDArr[idx].split('","')[x];
      if (regHans.test(strEXD) && !regKana.test(strEXD)) EXDENStr.push(strEXD);
      else EXDENStr.push(str);
    });
    EXDENArr.push(EXDENStr.join('","'));
    bar.increment();
  });
  mkdir(newPath), mkdir(newPathOG);
  fs.writeFileSync(newPath, EXDENArr.join("\n"));
  fs.writeFileSync(
    newPathOG,
    EXDENArr.join("\n").replaceAll("艾奧傑亞", "艾歐澤亞")
  );
  bar.stop();
};

// 將過度轉換中文轉回日文
const cht2jp = (EXD) => {
  const JPNew = EXD.replace("EXD", "JPNew");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPNewArr = fs.existsSync(JPNew)
    ? fs.readFileSync(JPNew, "utf8").split("\n")
    : [];
  const bar = new progress.SingleBar(
    { format: format(EXD.padEnd(pad, " ")) },
    progress.Presets.shades_classic
  );
  bar.start(EXDArr.length, 0);
  EXDArr.forEach((EXDLine, x) => {
    const EXDStr = EXDLine.split('","');
    const JPNewStr = JPNewArr[x].split('","');
    EXDStr.forEach((str, y) => {
      if (regKana.test(str) && str !== JPNewStr[y])
        EXDArr[x] = EXDArr[x].replace(str, JPNewStr[y]);
    });
    bar.increment();
  });
  fs.writeFileSync(EXD, EXDArr.join("\n"));
  bar.stop();
};

// 偵測編碼錯誤
const hexCheck = (EXD) => {
  const content = fs.readFileSync(EXD, "utf8");
  if (content.indexOf("�") >= 0) console.log(EXD);
};

// 比對版本微小差異
const charCompare = (EXD, len) => {
  const JPOld = EXD.replace("EXD", "JPOld");
  const EXDOld = EXD.replace("EXD", "EXDOld");
  const EXDArr = fs.readFileSync(EXD, "utf8").split("\n");
  const JPOldArr = fs.existsSync(JPOld)
    ? fs.readFileSync(JPOld, "utf8").split("\n")
    : [];
  const EXDOldArr = fs.existsSync(EXDOld)
    ? fs.readFileSync(EXDOld, "utf8").split("\n")
    : [];
  EXDArr.forEach((EXDLine) => {
    const EXDStr = EXDLine.split('","');
    const index = EXDStr[0] + '"';
    let JPOldStr = JPOldArr.find((ele) => ele.indexOf(index) === 0);
    let EXDOldStr = EXDOldArr.find((ele) => ele.indexOf(index) === 0);
    if (JPOldStr && EXDOldStr) {
      JPOldStr = JPOldStr.split('","');
      EXDOldStr = EXDOldStr.split('","');
      EXDStr.forEach((str, i) => {
        if (
          regKana.test(str) &&
          JPOldStr[i] &&
          EXDOldStr[i] &&
          !regKana.test(EXDOldStr[i])
        ) {
          const diff = Diff.diffChars(str, JPOldStr[i]);
          if (diff.length === 2 || diff.length > len) return;
          diff.forEach((part) => {
            const color = part.added ? "green" : part.removed ? "red" : "grey";
            process.stderr.write(part.value[color]);
          });
          console.log("\n===========================");
          console.log(str);
          console.log(JPOldStr[i]);
          console.log(EXDOldStr[i]);
          console.log("===========================");
        }
      });
    }
  });
};

// 其他測試用
const other = (EXD) => {};
const other2 = () => {
  const count = [0, 0];
  const hexString = [
    "020828E804FF19021A0202030212023F03022003E80203E7B49A021A020103FF0A022003E80203E7B49A03",
  ];
  hexString.forEach((str) => {
    let newStr = str.replaceAll("<hex:", "").replaceAll(">", "");
    [...newStr].forEach((char) => {
      if (!/[A-F0-9]/.test(char)) {
        const newChar = encodeURIComponent(char).replaceAll("%", "");
        newStr = newStr.replaceAll(char, newChar);
      }
    });
    const hexArr = [];
    let hexLv = -1;
    let hexNo = new Array(6).fill(0);
    const newArr = newStr.match(/.{1,2}/g);
    newArr.forEach((hex, i) => {
      const prev = newArr[i - 1];
      const next = newArr[i + 1];
      // 第二個 FF 時，將 hexLv 返回一層，與前個 FF 同層
      if (hex === "FF" && hexLv % 2 !== 0) hexLv--;
      // 遇到 02 或 FF 時，新增一層
      const flag = [[hex === "FF"]];
      flag[1] = [hex === "02", newArr[i - 2] !== "02" || hexLv % 2 !== 0];
      flag[1].push(...[prev !== "FF", prev !== "E8", prev !== "02"]);
      if (flag[0].indexOf(false) === -1 || flag[1].indexOf(false) === -1)
        hexLv++, hexNo[hexLv]++;
      // 遇到斷點，返回一層
      const flag2 = [hex === "EB"];
      flag2[1] = hex === "E8" && next === "02";
      flag2[2] = hex === "E9" && next === "08";
      if (flag2.indexOf(true) !== -1 && hexLv % 2 !== 0)
        (hexNo[hexLv] = 0), hexLv--;
      // 遇到 03 結尾，返回一層
      let flag3 = [hex === "03", prev !== "FF", prev !== "E8", prev !== "EB"];
      // flag3.push(prev !== "02" || newArr[i - 2] !== "E8");
      let flag4 = newArr[i - 2] !== "02" || newArr[i - 3] === "02";
      flag4 = flag4 || newArr[i - 3] === "E8";
      flag4 = flag4 || (newArr[i - 2] === "02" && newArr[i - 4] === "02");
      if (flag3.indexOf(false) === -1 && flag4) (hexNo[hexLv] = 0), hexLv--;
      if (i === newArr.length - 1) (hexNo[hexLv] = 0), hexLv--;

      if (flag3.indexOf(false) === -1 && flag4 && hexLv === 0)
        (hexLv = 0), (hexNo = new Array(6).fill(0));
      // console.log(hexNo, hexLv, hex);

      hexArr.forEach((arr) => {
        const subArr = [...arr[0]].map((str) => Number(str));
        const len = subArr.filter((x, j) => x !== 0 && x !== hexNo[j]).length;
        if (len === 0 && !arr[2]) arr[1] += hex;
        if (hexLv + 1 < subArr.filter((x) => x > 0).length) arr[2] = true;
      });
      if (flag[0].indexOf(false) === -1 || flag[1].indexOf(false) === -1)
        hexArr.push([hexNo.join(""), hex]);
      // console.log(hexLv, hex, JSON.stringify(hexArr));
    });
    hexArr.forEach((item) => {
      let type = item[1].slice(0, 2);
      let newItem = item[1].split("");
      const len10 = item[1].length / 2;
      if (type === "03") {
        const len16 = (len10 - 2).toString(16).padStart(2, "0").toUpperCase();
        newItem[4] = len16.substring(0, 1);
        newItem[5] = len16.substring(1, 2);
      }
      if (type === "FF") {
        const len16 = (len10 - 1).toString(16).padStart(2, "0").toUpperCase();
        newItem[2] = len16.substring(0, 1);
        newItem[3] = len16.substring(1, 2);
      }
      newItem = newItem.join("");
      if (newItem !== item[1]) {
        count[1]++;
        console.log(newStr);
        console.log("ORG：" + item[1]);
        console.log("NEW：" + newItem);
        console.log("========================================");
      } else count[0]++;
    });
    // lines[idx] = lines[idx].replace(str, "<hex:" + newStr + ">");
    // fs.writeFileSync(file, lines.join("\n"));
  });
  console.log("O：" + count[0]);
  console.log("X：" + count[1]);
};
