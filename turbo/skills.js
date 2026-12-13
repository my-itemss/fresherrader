// A plain skills dictionary: canonical name -> spellings found in resumes and job posts.
// No AI: matching is word-boundary text search. Add your own lines freely.
export const SKILLS = {
  JavaScript: ['javascript', 'js', 'es6', 'ecmascript'], TypeScript: ['typescript'], Java: ['java', 'core java', 'j2ee'],
  Python: ['python', 'python3'], 'C++': ['c++', 'cpp'], 'C#': ['c#', 'csharp'], C: ['c programming', 'c language'],
  Go: ['golang', 'go lang'], Rust: ['rust'], Kotlin: ['kotlin'], Swift: ['swift', 'swiftui'], 'Objective-C': ['objective-c', 'objective c'],
  PHP: ['php'], Ruby: ['ruby'], Scala: ['scala'], Dart: ['dart'], R: ['r programming'], Bash: ['bash', 'shell scripting', 'shell script'],
  HTML: ['html', 'html5'], CSS: ['css', 'css3'], Sass: ['sass', 'scss'], Tailwind: ['tailwind', 'tailwindcss', 'tailwind css'], Bootstrap: ['bootstrap'],
  React: ['react', 'reactjs', 'react.js'], 'Next.js': ['next.js', 'nextjs', 'next js'], Angular: ['angular', 'angularjs'], Vue: ['vue', 'vuejs', 'vue.js'],
  Svelte: ['svelte'], Redux: ['redux'], jQuery: ['jquery'], Webpack: ['webpack'], Vite: ['vite'],
  'Node.js': ['node.js', 'nodejs', 'node js'], Express: ['express.js', 'expressjs', 'express js'], NestJS: ['nestjs', 'nest.js'],
  Spring: ['spring boot', 'springboot', 'spring framework', 'spring mvc'], Django: ['django'], Flask: ['flask'], FastAPI: ['fastapi'],
  '.NET': ['.net', 'dotnet', 'asp.net'], Laravel: ['laravel'], 'Ruby on Rails': ['ruby on rails', 'rails'],
  SQL: ['sql', 'pl/sql'], MySQL: ['mysql'], PostgreSQL: ['postgresql', 'postgres'], MongoDB: ['mongodb', 'mongo db', 'mongo'], Redis: ['redis'],
  SQLite: ['sqlite'], Cassandra: ['cassandra'], DynamoDB: ['dynamodb'], Elasticsearch: ['elasticsearch', 'elastic search'], Firebase: ['firebase'],
  GraphQL: ['graphql'], 'REST APIs': ['rest api', 'rest apis', 'restful', 'restful api', 'restful apis'], gRPC: ['grpc'],
  Kafka: ['kafka'], RabbitMQ: ['rabbitmq'],
  AWS: ['aws', 'amazon web services'], Azure: ['azure'], GCP: ['gcp', 'google cloud'], Docker: ['docker'], Kubernetes: ['kubernetes', 'k8s'],
  Terraform: ['terraform'], Jenkins: ['jenkins'], 'CI/CD': ['ci/cd', 'cicd', 'continuous integration'], Git: ['git', 'github', 'gitlab'],
  Linux: ['linux', 'unix'], Nginx: ['nginx'], Ansible: ['ansible'], Prometheus: ['prometheus'], Grafana: ['grafana'],
  'Data Structures': ['data structures', 'dsa'], Algorithms: ['algorithms', 'algorithm'], 'System Design': ['system design', 'low level design', 'high level design', 'lld', 'hld'],
  OOP: ['oop', 'oops', 'object oriented', 'object-oriented'], 'Design Patterns': ['design patterns'], 'Operating Systems': ['operating systems', 'operating system'],
  'Computer Networks': ['computer networks', 'computer networking'], DBMS: ['dbms', 'database management'], Microservices: ['microservices', 'microservice'],
  Multithreading: ['multithreading', 'multi-threading', 'concurrency'], Agile: ['agile', 'scrum'], 'Unit Testing': ['unit testing', 'unit tests'],
  JUnit: ['junit'], Jest: ['jest'], Pytest: ['pytest'], Selenium: ['selenium'], Cypress: ['cypress'], Postman: ['postman'], TDD: ['tdd'],
  WebSockets: ['websocket', 'websockets'], OAuth: ['oauth', 'oauth2'], JWT: ['jwt'], Maven: ['maven'], Gradle: ['gradle'], Jira: ['jira'], Figma: ['figma'],
  'Machine Learning': ['machine learning', 'ml'], 'Deep Learning': ['deep learning'], NLP: ['nlp', 'natural language processing'],
  'Computer Vision': ['computer vision', 'opencv'], TensorFlow: ['tensorflow'], PyTorch: ['pytorch'], 'scikit-learn': ['scikit-learn', 'sklearn'],
  Pandas: ['pandas'], NumPy: ['numpy'], 'Data Analysis': ['data analysis', 'data analytics'], Spark: ['spark', 'pyspark'], Hadoop: ['hadoop'],
  Airflow: ['airflow'], Tableau: ['tableau'], 'Power BI': ['power bi', 'powerbi'], LLM: ['llm', 'llms', 'large language model', 'large language models'],
  'Generative AI': ['generative ai', 'genai'],
  Android: ['android'], iOS: ['ios'], 'React Native': ['react native'], Flutter: ['flutter'], 'Jetpack Compose': ['jetpack compose'],
};

const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
const RULES = Object.entries(SKILLS).map(([name, aliases]) =>
  [name, new RegExp(`(?<![a-z0-9+#.])(?:${aliases.map(esc).join('|')})(?![a-z0-9+#])`, 'i')]);

export const extractSkills = text => {
  const t = String(text || '');
  return RULES.filter(([, re]) => re.test(t)).map(([name]) => name);
};
