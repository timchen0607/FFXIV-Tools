const fs = require("fs");
const path = require("path");
let FileList = [];
let count = 0;

const scanAllFile = (dir) => {
  let arr = fs.readdirSync(dir);
  arr.forEach((item) => {
    const fullPath = path.join(dir, item);
    const stats = fs.statSync(fullPath).isDirectory();
    if (stats) scanAllFile(fullPath);
    else FileList.push(fullPath);
  });
  return FileList;
};
const transform = (file) => {
  let Arr = fs.readFileSync(file, "utf8").split("\n");
  Arr.forEach((hexItem) => {
    let hexStringArr = hexItem.match(/<hex:.*?>/g);
    if (hexStringArr)
      hexStringArr.forEach((hexString) => {
        let newHexString = hexString;
        hexString = hexString.replace("<hex:", "").replace(">", "");
        let hexArray = [];
        let hexClass = [0, 0];
        for (let idx = 0; idx <= hexString.length - 2; idx += 2) {
          const hex = hexString.slice(idx, idx + 2);
          if (
            hex === "02" &&
            hexString.slice(idx - 2, idx) !== "FF" &&
            hexString.slice(idx - 4, idx - 2) !== "02"
          )
            hexClass = [(hexClass[0] += 1), 0];
          if (hex === "FF") hexClass[1]++;
          if (hex === "03" && hexString.slice(idx - 2, idx) !== "FF") {
            let locked = 0;
            hexArray.forEach((arr) => {
              if (arr[0] > locked && !arr[3]) locked = arr[0];
            });
            hexArray.forEach((arr) => {
              if (arr[0] === locked) arr[3] = true;
            });
            hexClass = [(hexClass[0] -= 1), 0];
            hexArray.forEach((arr) => {
              if (arr[0] === hexClass[0] && arr[1] > hexClass[1])
                hexClass[1] = arr[1];
            });
          }
          hexArray.forEach((arr) => {
            if (!arr[3]) {
              if (arr[0] < hexClass[0]) arr[2] += hex;
              if (arr[0] === hexClass[0] && arr[1] === 0) arr[2] += hex;
              else if (arr[0] === hexClass[0] && arr[1] === hexClass[1])
                arr[2] += hex;
            }
          });
          if (
            (hex === "02" &&
              hexString.slice(idx - 2, idx) !== "FF" &&
              hexString.slice(idx - 4, idx - 2) !== "02") ||
            hex === "FF"
          )
            hexArray.push([...hexClass, hex]);
        }
        let flag = false;
        hexArray.forEach((item) => {
          let type = item[2].slice(0, 2);
          let newItem = item[2].split("");
          const len10 = item[2].length / 2;
          if (type === "03") {
            const len16 = (len10 - 2)
              .toString(16)
              .padStart(2, "0")
              .toUpperCase();
            newItem[4] = len16.substring(0, 1);
            newItem[5] = len16.substring(1, 2);
          }
          if (type === "FF") {
            const len16 = (len10 - 1)
              .toString(16)
              .padStart(2, "0")
              .toUpperCase();
            newItem[2] = len16.substring(0, 1);
            newItem[3] = len16.substring(1, 2);
          }
          newItem = newItem.join("");
          if (newItem !== item[2]) {
            console.log("========================================");
            console.log(newItem);
            console.log(item[2]);
            console.log("========================================");
            count++;
            flag = true;
          }
        });

        // if (flag) {
        //   count++;
        //   console.log(file);
        //   console.log("++++++++++++++++++");
        // }
        // console.log(hexClass);
        // console.log(hexArray);
        // hexString = "<hex:" + hexString + ">";
        // if (newHexString !== hexString) {
        //   console.log("========================================");
        //   console.log("OLD：" + hexString);
        //   console.log("NEW：" + newHexString);
        //   console.log("========================================");
        // }
      });
  });
  // fs.writeFileSync(file, Arr.join("\n"));
  // console.log(file);
};

scanAllFile("./EXD");
// FileList.forEach((file) => transform(file));
transform(FileList[6]);
console.log(count);
