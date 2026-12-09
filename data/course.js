/* 코스 목차. 챕터 내용 원본은 tools/chapters-src/<id>.js, 앱이 읽는 인코딩본은 data/chapters/<id>.js (tools/build-chapters.js 로 생성).
 * tier: A(핵심, 문항 6~8 + 코드 과제), B(문항 4~5), C(요약 + 2~3문항)
 * 2·3부를 추가할 때는 parts 배열에 항목을 추가하면 된다.
 */
window.COURSE = {
  title: "코어 자바스크립트",
  sourceBase: "https://ko.javascript.info/",
  parts: [{
    id: "part1",
    title: "1부 · 코어 자바스크립트",
    sections: [
      { id: "getting-started", no: 1, title: "소개", tier: "C", chapters: [
        ["intro", "자바스크립트란?"], ["manuals-specifications", "매뉴얼과 명세서"], ["code-editors", "코드 에디터"], ["devtools", "개발자 콘솔"] ] },
      { id: "first-steps", no: 2, title: "자바스크립트 기본", tier: "A", chapters: [
        ["hello-world", "Hello, world!"], ["structure", "코드 구조"], ["strict-mode", "엄격 모드"], ["variables", "변수와 상수"], ["types", "자료형"],
        ["alert-prompt-confirm", "alert, prompt, confirm을 이용한 상호작용"], ["type-conversions", "형 변환"], ["operators", "기본 연산자와 수학"],
        ["comparison", "비교 연산자"], ["ifelse", "if와 '?'를 사용한 조건 처리"], ["logical-operators", "논리 연산자"],
        ["nullish-coalescing-operator", "nullish 병합 연산자 '??'"], ["while-for", "while과 for 반복문"], ["switch", "switch문"],
        ["function-basics", "함수"], ["function-expressions", "함수 표현식"], ["arrow-functions-basics", "화살표 함수 기본"], ["javascript-specials", "기본 문법 요약"] ] },
      { id: "code-quality", no: 3, title: "코드 품질", tier: "C", chapters: [
        ["debugging-chrome", "Chrome으로 디버깅하기"], ["coding-style", "코딩 스타일"], ["comments", "주석"], ["ninja-code", "닌자 코드"],
        ["testing-mocha", "테스트 자동화와 Mocha"], ["polyfills", "폴리필"] ] },
      { id: "object-basics", no: 4, title: "객체: 기본", tier: "A", chapters: [
        ["object", "객체"], ["object-copy", "참조에 의한 객체 복사"], ["garbage-collection", "가비지 컬렉션"], ["object-methods", "메서드와 this"],
        ["constructor-new", "new 연산자와 생성자 함수"], ["optional-chaining", "옵셔널 체이닝 '?.'"], ["symbol", "심볼형"], ["object-toprimitive", "객체를 원시형으로 변환하기"] ] },
      { id: "data-types", no: 5, title: "자료구조와 자료형", tier: "A", chapters: [
        ["primitives-methods", "원시값의 메서드"], ["number", "숫자형"], ["string", "문자열"], ["array", "배열"], ["array-methods", "배열과 메서드"],
        ["iterable", "iterable 객체"], ["map-set", "맵과 셋"], ["weakmap-weakset", "위크맵과 위크셋"], ["keys-values-entries", "Object.keys, values, entries"],
        ["destructuring-assignment", "구조 분해 할당"], ["date", "Date 객체와 날짜"], ["json", "JSON과 메서드"] ] },
      { id: "advanced-functions", no: 6, title: "함수 심화학습", tier: "A", chapters: [
        ["recursion", "재귀와 스택"], ["rest-parameters-spread", "나머지 매개변수와 전개 구문"], ["closure", "변수의 유효범위와 클로저"], ["var", "오래된 var"],
        ["global-object", "전역 객체"], ["function-object", "객체로서의 함수와 기명 함수 표현식"], ["new-function", "new Function 문법"],
        ["settimeout-setinterval", "setTimeout과 setInterval을 이용한 호출 스케줄링"], ["call-apply-decorators", "call/apply와 데코레이터, 포워딩"],
        ["bind", "함수 바인딩"], ["arrow-functions", "화살표 함수 다시 살펴보기"] ] },
      { id: "object-properties", no: 7, title: "객체 프로퍼티 설정", tier: "B", chapters: [
        ["property-descriptors", "프로퍼티 플래그와 설명자"], ["property-accessors", "프로퍼티 getter와 setter"] ] },
      { id: "prototypes", no: 8, title: "프로토타입과 프로토타입 상속", tier: "A", chapters: [
        ["prototype-inheritance", "프로토타입 상속"], ["function-prototype", "함수의 prototype 프로퍼티"], ["native-prototypes", "내장 객체의 프로토타입"],
        ["prototype-methods", "프로토타입 메서드와 __proto__가 없는 객체"] ] },
      { id: "classes", no: 9, title: "클래스", tier: "A", chapters: [
        ["class", "클래스와 기본 문법"], ["class-inheritance", "클래스 상속"], ["static-properties-methods", "정적 메서드와 정적 프로퍼티"],
        ["private-protected-properties-methods", "private, protected 프로퍼티와 메서드"], ["extend-natives", "내장 클래스 확장하기"],
        ["instanceof", "'instanceof'로 클래스 확인하기"], ["mixins", "믹스인"] ] },
      { id: "error-handling", no: 10, title: "에러 핸들링", tier: "A", chapters: [
        ["try-catch", "'try..catch'와 에러 핸들링"], ["custom-errors", "커스텀 에러와 에러 확장"] ] },
      { id: "async", no: 11, title: "프라미스와 async, await", tier: "A", chapters: [
        ["callbacks", "콜백"], ["promise-basics", "프라미스"], ["promise-chaining", "프라미스 체이닝"], ["promise-error-handling", "프라미스와 에러 핸들링"],
        ["promise-api", "프라미스 API"], ["promisify", "프라미스화"], ["microtask-queue", "마이크로태스크"], ["async-await", "async와 await"] ] },
      { id: "generators-iterators", no: 12, title: "제너레이터와 비동기 이터레이션", tier: "B", chapters: [
        ["generators", "제너레이터"], ["async-iterators-generators", "async 이터레이터와 제너레이터"] ] },
      { id: "modules", no: 13, title: "모듈", tier: "B", chapters: [
        ["modules-intro", "모듈 소개"], ["import-export", "모듈 내보내고 가져오기"], ["modules-dynamic-imports", "동적으로 모듈 가져오기"] ] },
      { id: "js-misc", no: 14, title: "기타", tier: "B", chapters: [
        ["proxy", "Proxy와 Reflect"], ["eval", "Eval: 문자열 코드 실행하기"], ["currying-partials", "커링"], ["reference-type", "참조 타입"], ["bigint", "BigInt"] ] }
    ]
  }]
};
