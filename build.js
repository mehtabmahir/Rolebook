import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

const modules = ['app.js','fields.js','matching.js','workflow.js','spreadsheet.js','ui.js','start.js','setup-server.js','setup.js'];
const assets = ['style.css','index.html','setup.html','setup.css','LICENSE','README.md','package.json','package-lock.json','Launch.command'];
const tests = ['matching-test.js','workflow-test.js','request-test.js','setup-test.js','ui-test.js','test.js','build.js'];
for (const name of [...modules, ...tests]) {
    execFileSync(process.execPath, ['--check',name]);
    const source = ts.createSourceFile(name,fs.readFileSync(name,'utf8'),ts.ScriptTarget.Latest,true);
    function inspect(node) {
        if (ts.isDebuggerStatement(node) ||
            (ts.isCallExpression(node) && ['eval','Function','document.write'].includes(node.expression.getText(source))) ||
            (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsToken,ts.SyntaxKind.ExclamationEqualsToken].includes(node.operatorToken.kind) &&
             node.right.kind !== ts.SyntaxKind.NullKeyword)) {
            throw Error(name + ' line ' + (source.getLineAndCharacterOfPosition(node.getStart()).line+1) + ' unsafe expression or loose equality');
        }
        ts.forEachChild(node,inspect);
    }
    inspect(source);
}
if (!process.argv.includes('--lint')) {
    const dest = fs.mkdtempSync('dist-');
    for (const file of [...modules,...assets,...tests,'.gitignore']) {
        if (!fs.lstatSync(file).isFile()) throw Error('Expected source file');
        fs.copyFileSync(file,dest+'/'+file,fs.constants.COPYFILE_EXCL);
    }
    console.log(dest);
}
