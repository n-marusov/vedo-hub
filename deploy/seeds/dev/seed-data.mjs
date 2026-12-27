// Seed definitions for the VEDO Core dev environment.
//
// The default ontology mirrors specs/domain/ontology.ttl (VEDO Hub domain
// model) and adds a small ABox so the workspace, commits, comments and
// releases have realistic content. The demo projects are built from
// deploy/seeds/vedo-demos/*.json plus a minimal ABox per project, except
// ENVO which is parsed from deploy/seeds/vedo-demos/envo.obo.

export const GROUPS = [
  {
    key: 'dev',
    name: 'VEDO Dev',
    slug: 'vedo-dev',
    visibility: 'Private',
    description: 'Development workspace for VEDO Core'
  },
  {
    key: 'platform',
    name: 'Platform',
    slug: 'platform',
    parent: 'dev',
    visibility: 'Private',
    description: 'Platform engineering team'
  },
  {
    key: 'demos',
    name: 'VEDO Demos',
    slug: 'vedo-demos',
    visibility: 'Public',
    description: 'Public demo projects for exploring and forking VEDO Core'
  }
]

export const DEFAULT_PROJECT = {
  key: 'default',
  name: 'VEDO Hub Domain',
  slug: 'vedo-hub-domain',
  group: 'platform',
  visibility: 'Private',
  description: 'Default ontology: VEDO Hub domain model (organization, ontologies, versioning, publishing, support)',
  ontology: {
    name: 'VEDO Hub Domain',
    classes: [
      {
        id: 'ScopeNode',
        label: 'Узел области',
        comment: 'Группа или проект в иерархии организации.'
      },
      { id: 'Group', label: 'Группа', parents: ['ScopeNode'] },
      { id: 'Project', label: 'Проект', parents: ['ScopeNode'] },
      {
        id: 'OntologyArtifact',
        label: 'Онтология',
        comment: 'Контейнер классов, свойств и индивидов проекта.'
      },
      { id: 'Class', label: 'Класс' },
      { id: 'Property', label: 'Свойство' },
      { id: 'Individual', label: 'Индивид' },
      {
        id: 'Commit',
        label: 'Коммит',
        comment: 'Атомарное изменение онтологии в ветке.'
      },
      { id: 'Branch', label: 'Ветка' },
      { id: 'MergeRequest', label: 'Запрос на слияние' },
      { id: 'Release', label: 'Релиз' },
      { id: 'Comment', label: 'Комментарий' },
      { id: 'SupportTicket', label: 'Тикет поддержки' },
      { id: 'Membership', label: 'Членство' }
    ],
    properties: [
      {
        id: 'belongsTo',
        label: 'принадлежит',
        type: 'object',
        domains: ['OntologyArtifact'],
        ranges: ['ScopeNode']
      },
      {
        id: 'hasBranch',
        label: 'имеет ветку',
        type: 'object',
        domains: ['OntologyArtifact'],
        ranges: ['Branch']
      },
      {
        id: 'hasCommit',
        label: 'имеет коммит',
        type: 'object',
        domains: ['Branch'],
        ranges: ['Commit']
      },
      {
        id: 'mergesInto',
        label: 'сливается в',
        type: 'object',
        domains: ['MergeRequest'],
        ranges: ['Branch']
      },
      {
        id: 'publishedAs',
        label: 'опубликован как',
        type: 'object',
        domains: ['Commit'],
        ranges: ['Release']
      },
      {
        id: 'hasMember',
        label: 'имеет участника',
        type: 'object',
        domains: ['ScopeNode'],
        ranges: ['Membership']
      },
      {
        id: 'hasClass',
        label: 'содержит класс',
        type: 'object',
        domains: ['OntologyArtifact'],
        ranges: ['Class']
      },
      {
        id: 'hasProperty',
        label: 'содержит свойство',
        type: 'object',
        domains: ['OntologyArtifact'],
        ranges: ['Property']
      },
      {
        id: 'hasIndividual',
        label: 'содержит индивид',
        type: 'object',
        domains: ['OntologyArtifact'],
        ranges: ['Individual']
      },
      {
        id: 'hasComment',
        label: 'имеет комментарий',
        type: 'object',
        domains: ['Commit'],
        ranges: ['Comment']
      },
      {
        id: 'hasSupportTicket',
        label: 'имеет тикет поддержки',
        type: 'object',
        domains: ['Project'],
        ranges: ['SupportTicket']
      },
      {
        id: 'role',
        label: 'роль',
        type: 'datatype',
        domains: ['Membership'],
        xsdType: 'string'
      },
      {
        id: 'visibility',
        label: 'видимость',
        type: 'datatype',
        domains: ['ScopeNode'],
        xsdType: 'string'
      },
      {
        id: 'isProtected',
        label: 'защищена',
        type: 'datatype',
        domains: ['Branch'],
        xsdType: 'boolean'
      },
      {
        id: 'doi',
        label: 'DOI',
        type: 'datatype',
        domains: ['Release'],
        xsdType: 'string'
      },
      {
        id: 'isAggregateRoot',
        label: 'агрегатный корень',
        type: 'datatype',
        xsdType: 'boolean'
      }
    ],
    individuals: [
      {
        id: 'vedoHub',
        classId: 'Project',
        label: 'VEDO Hub',
        comment: 'Демонстрационный проект онтологии домена VEDO Hub.',
        literals: [{ propertyId: 'visibility', value: 'Public', xsdType: 'string' }],
        refs: [
          { propertyId: 'hasMember', targetId: 'aliceMembership' },
          { propertyId: 'hasSupportTicket', targetId: 'supportTicket1' }
        ]
      },
      {
        id: 'vedoHubOntology',
        classId: 'OntologyArtifact',
        label: 'VEDO Hub Domain Ontology',
        comment: 'Онтология домена, описывающая группы, проекты, версии и публикации.',
        refs: [
          { propertyId: 'belongsTo', targetId: 'vedoHub' },
          { propertyId: 'hasBranch', targetId: 'mainBranch' }
        ]
      },
      {
        id: 'mainBranch',
        classId: 'Branch',
        label: 'main',
        comment: 'Основная ветка онтологии.',
        literals: [{ propertyId: 'isProtected', value: 'true', xsdType: 'boolean' }],
        refs: [{ propertyId: 'hasCommit', targetId: 'initialCommit' }]
      },
      {
        id: 'initialCommit',
        classId: 'Commit',
        label: 'Initial ontology',
        comment: 'Первый коммит с классами, свойствами и примерами индивидов.',
        refs: [
          { propertyId: 'publishedAs', targetId: 'release1' },
          { propertyId: 'hasComment', targetId: 'demoComment' }
        ]
      },
      {
        id: 'release1',
        classId: 'Release',
        label: 'v1.0.0',
        comment: 'Первый публичный релиз онтологии.',
        literals: [{ propertyId: 'doi', value: '10.5281/vedo.hub.demo', xsdType: 'string' }]
      },
      {
        id: 'aliceMembership',
        classId: 'Membership',
        label: 'Alice — Owner',
        literals: [{ propertyId: 'role', value: 'Owner', xsdType: 'string' }]
      },
      {
        id: 'demoComment',
        classId: 'Comment',
        label: 'Комментарий к классу Commit',
        comment: 'Коммит хранит только дельту изменений, а Neo4j материализуется при checkout.'
      },
      {
        id: 'supportTicket1',
        classId: 'SupportTicket',
        label: 'Тикет #1',
        comment: 'Проверить отображение истории коммитов в рабочем пространстве.'
      }
    ]
  }
}

export const DEV_PROJECT = {
  key: 'vedo-core-dev',
  name: 'VEDO Core Dev',
  slug: 'vedo-core-dev',
  group: 'dev',
  visibility: 'Private',
  description: 'Development workspace ontology for VEDO Core platform services',
  ontology: {
    name: 'VEDO Core Dev',
    classes: [
      {
        id: 'PlatformService',
        label: 'Сервис платформы',
        comment: 'Компонент платформы VEDO Core.'
      },
      { id: 'ApiGateway', label: 'API Gateway', parents: ['PlatformService'] },
      { id: 'AuthService', label: 'Auth Service', parents: ['PlatformService'] },
      { id: 'OntologyService', label: 'Ontology Service', parents: ['PlatformService'] },
      { id: 'VersioningService', label: 'Versioning Service', parents: ['PlatformService'] }
    ],
    properties: [
      {
        id: 'dependsOn',
        label: 'зависит от',
        type: 'object',
        domains: ['PlatformService'],
        ranges: ['PlatformService']
      },
      {
        id: 'endpoint',
        label: 'endpoint',
        type: 'datatype',
        domains: ['PlatformService'],
        xsdType: 'string'
      }
    ],
    individuals: [
      {
        id: 'vedoGateway',
        classId: 'ApiGateway',
        label: 'vedo-api-gateway',
        comment: 'Единая точка входа API Gateway в dev-стеке.',
        literals: [{ propertyId: 'endpoint', value: 'http://api-gateway:8080', xsdType: 'string' }]
      },
      {
        id: 'vedoAuth',
        classId: 'AuthService',
        label: 'vedo-auth-service',
        comment: 'Сервис аутентификации и организации.',
        refs: [{ propertyId: 'dependsOn', targetId: 'vedoGateway' }]
      }
    ]
  }
}

export const DEMO_PROJECTS = [
  {
    key: 'organization',
    name: 'Organization',
    slug: 'organization',
    description: 'Organization structure: departments, employees and positions',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'product',
    name: 'Product',
    slug: 'product',
    description: 'Product catalog: products, categories, manufacturers and reviews',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'process',
    name: 'Process',
    slug: 'process',
    description: 'Business processes: steps, inputs, outputs and agents',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'glossary',
    name: 'Glossary',
    slug: 'glossary',
    description: 'Controlled glossary: terms, definitions, related terms and sources',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'event',
    name: 'Event',
    slug: 'event',
    description: 'Events: participants, locations and dates',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'envo',
    name: 'ENVO',
    slug: 'envo',
    description: 'Environment Ontology (ENVO): environments, materials, biomes, processes and habitats',
    visibility: 'Public',
    group: 'demos'
  }
]

// Minimal ABox per demo project; TBox comes from deploy/seeds/vedo-demos/*.json.
export const DEMO_INDIVIDUALS = {
  organization: [
    {
      id: 'acme',
      classId: 'Organization',
      label: 'Acme Knowledge Systems',
      comment: 'Пример организации.',
      literals: [
        { propertyId: 'foundedYear', value: '1998', xsdType: 'integer' }
      ],
      refs: [
        { propertyId: 'hasDepartment', targetId: 'researchDept' },
        { propertyId: 'employs', targetId: 'aliceEmployee' }
      ]
    },
    {
      id: 'researchDept',
      classId: 'Department',
      label: 'Research Department',
      refs: [{ propertyId: 'hasPosition', targetId: 'researchLead' }]
    },
    {
      id: 'aliceEmployee',
      classId: 'Employee',
      label: 'Alice Researcher',
      literals: [
        { propertyId: 'employeeName', value: 'Alice Researcher', xsdType: 'string' }
      ],
      refs: [
        { propertyId: 'worksIn', targetId: 'researchDept' },
        { propertyId: 'hasPosition', targetId: 'researchLead' }
      ]
    },
    {
      id: 'researchLead',
      classId: 'Position',
      label: 'Research Lead'
    }
  ],
  product: [
    {
      id: 'atlasLaptop',
      classId: 'Product',
      label: 'Atlas Laptop',
      literals: [
        { propertyId: 'productName', value: 'Atlas Laptop', xsdType: 'string' },
        { propertyId: 'price', value: '1299.00', xsdType: 'float' }
      ],
      refs: [
        { propertyId: 'hasCategory', targetId: 'electronics' },
        { propertyId: 'manufacturedBy', targetId: 'atlasCorp' },
        { propertyId: 'hasReview', targetId: 'atlasReview' }
      ]
    },
    { id: 'electronics', classId: 'Category', label: 'Electronics' },
    { id: 'atlasCorp', classId: 'Manufacturer', label: 'Atlas Corp' },
    {
      id: 'atlasReview',
      classId: 'Review',
      label: 'Atlas Laptop review',
      literals: [{ propertyId: 'rating', value: '5', xsdType: 'integer' }]
    }
  ],
  process: [
    {
      id: 'onboardingProcess',
      classId: 'Process',
      label: 'Employee Onboarding',
      refs: [{ propertyId: 'hasStep', targetId: 'collectDocs' }]
    },
    {
      id: 'collectDocs',
      classId: 'Step',
      label: 'Collect documents',
      refs: [
        { propertyId: 'consumes', targetId: 'applicantDocs' },
        { propertyId: 'produces', targetId: 'verifiedProfile' },
        { propertyId: 'performedBy', targetId: 'hrAgent' }
      ]
    },
    { id: 'applicantDocs', classId: 'Input', label: 'Applicant documents' },
    { id: 'verifiedProfile', classId: 'Output', label: 'Verified profile' },
    { id: 'hrAgent', classId: 'Agent', label: 'HR Agent' }
  ],
  glossary: [
    {
      id: 'ontologyTerm',
      classId: 'Term',
      label: 'Ontology',
      literals: [
        { propertyId: 'termName', value: 'Ontology', xsdType: 'string' }
      ],
      refs: [
        { propertyId: 'hasDefinition', targetId: 'ontologyDefinition' },
        { propertyId: 'relatedTo', targetId: 'knowledgeGraph' }
      ]
    },
    {
      id: 'ontologyDefinition',
      classId: 'Definition',
      label: 'Ontology definition',
      literals: [
        {
          propertyId: 'definitionText',
          value: 'A formal, explicit specification of a shared conceptualization.',
          xsdType: 'string'
        }
      ],
      refs: [{ propertyId: 'fromSource', targetId: 'specSource' }]
    },
    { id: 'knowledgeGraph', classId: 'RelatedTerm', label: 'Knowledge graph' },
    { id: 'specSource', classId: 'Source', label: 'Specification corpus' }
  ],
  event: [
    {
      id: 'vedoSummit',
      classId: 'Event',
      label: 'VEDO Summit 2026',
      literals: [
        { propertyId: 'eventName', value: 'VEDO Summit 2026', xsdType: 'string' },
        { propertyId: 'description', value: 'Annual ontology engineering meetup.', xsdType: 'string' }
      ],
      refs: [
        { propertyId: 'hasParticipant', targetId: 'aliceParticipant' },
        { propertyId: 'takesPlaceAt', targetId: 'berlin' },
        { propertyId: 'occursOn', targetId: 'summitDate' }
      ]
    },
    { id: 'aliceParticipant', classId: 'Participant', label: 'Alice Researcher' },
    { id: 'berlin', classId: 'Location', label: 'Berlin' },
    { id: 'summitDate', classId: 'DateTime', label: '2026-09-15T10:00:00Z' }
  ]
}

export const FEATURE_BRANCHES = {
  default: {
    name: 'feature/review-notes',
    message: 'Add review note class',
    classes: [
      {
        id: 'ReviewNote',
        label: 'Замечание проверки',
        comment: 'Комментарий, оставленный в рамках проверки изменения.',
        parents: ['Comment']
      }
    ]
  }
}

export const MERGE_REQUESTS = {
  default: [
    {
      sourceBranch: 'feature/review-notes',
      targetBranch: 'main',
      title: 'Add review note class',
      description: 'Introduces ReviewNote for comments left during ontology review.',
      author: 'alice',
      commits: [
        {
          message: 'Document review note severity',
          author: 'alice',
          triples: [
            { s: 'ReviewNote', p: 'rdfs:comment', o: 'Замечание проверки с уровнем важности.' }
          ]
        }
      ],
      notes: [
        { author: 'bob', body: 'Проверил: класс ReviewNote не конфликтует с базовой онтологией.' },
        { author: 'owner', body: 'Можно сливать после прохождения валидации.' }
      ],
      approval: 'owner'
    },
    {
      sourceBranch: 'feature/mr-workflow-notes',
      targetBranch: 'main',
      title: 'Document merge request notes',
      description: 'Adds a dedicated note class and documentation for MR discussions.',
      author: 'bob',
      commits: [
        {
          message: 'Add merge request note class',
          author: 'bob',
          triples: [
            { s: 'MergeRequestNote', p: 'rdf:type', o: 'owl:Class' },
            { s: 'MergeRequestNote', p: 'rdfs:label', o: 'Примечание запроса на слияние' },
            { s: 'MergeRequestNote', p: 'rdfs:subClassOf', o: 'Comment' }
          ]
        },
        {
          message: 'Document merge request note author',
          author: 'alice',
          triples: [
            {
              s: 'MergeRequestNote',
              p: 'rdfs:comment',
              o: 'Комментарий, привязанный к обсуждению merge request.'
            }
          ]
        }
      ],
      notes: [
        { author: 'alice', body: 'Структура заметок согласована с моделью комментариев.' }
      ]
    },
    {
      sourceBranch: 'feature/release-checklist',
      targetBranch: 'main',
      title: 'Add release checklist class',
      description: 'Adds ReleaseChecklist for release readiness checks.',
      author: 'alice',
      state: 'merged',
      commits: [
        {
          message: 'Add release checklist class',
          author: 'alice',
          triples: [
            { s: 'ReleaseChecklist', p: 'rdf:type', o: 'owl:Class' },
            { s: 'ReleaseChecklist', p: 'rdfs:label', o: 'Чек-лист релиза' },
            { s: 'ReleaseChecklist', p: 'rdfs:subClassOf', o: 'Release' }
          ]
        }
      ],
      notes: [
        { author: 'bob', body: 'Проверки релиза пройдены, можно публиковать.' }
      ],
      approval: 'owner'
    }
  ],
  organization: [
    {
      sourceBranch: 'feature/department-head',
      targetBranch: 'main',
      title: 'Add DepartmentHead class',
      description: 'Adds a class for department leadership.',
      author: 'bob',
      state: 'closed',
      commits: [
        {
          message: 'Add DepartmentHead class',
          author: 'bob',
          triples: [
            { s: 'DepartmentHead', p: 'rdf:type', o: 'owl:Class' },
            { s: 'DepartmentHead', p: 'rdfs:label', o: 'Руководитель подразделения' },
            { s: 'DepartmentHead', p: 'rdfs:subClassOf', o: 'Employee' }
          ]
        }
      ],
      notes: [
        { author: 'alice', body: 'Закрываю: класс будет добавлен отдельным MR после уточнения модели.' }
      ]
    }
  ]
}

export const MEMBERS = {
  default: [
    { userId: 'user-123', role: 'Owner' },
    { userId: 'alice', role: 'Maintainer' },
    { userId: 'bob', role: 'Developer' }
  ],
  demos: [
    { userId: 'user-123', role: 'Owner' },
    { userId: 'alice', role: 'Maintainer' },
    { userId: 'bob', role: 'Developer' }
  ]
}

// Comment threads keyed by project key. Entity IDs match ontology local IDs.
// Threads are seeded once under the project's canonical ontology_id; the API
// Gateway resolves project.id and ontology_id queries to the same scope.
export const COMMENTS = {
  default: [
    {
      entityId: 'Commit',
      entityType: 'class',
      threads: [
        {
          author: 'alice',
          body: 'Предлагаю явно указать, что коммит хранит только дельту изменений.',
          replies: [
            {
              author: 'bob',
              body: 'Согласен, добавлю это уточнение в комментарий класса.'
            },
            {
              author: 'owner',
              body: 'Отлично, оставляем формулировку.'
            }
          ]
        },
        {
          author: 'owner',
          body: 'Проверьте, пожалуйста, что ветка всегда указывает на head-коммит.',
          replies: [
            {
              author: 'alice',
              body: 'Да, поле head_commit_id обновляется при каждом коммите.'
            }
          ]
        }
      ]
    },
    {
      entityId: 'hasBranch',
      entityType: 'property',
      threads: [
        {
          author: 'bob',
          body: 'Может ли одна онтология иметь несколько веток?',
          replies: [
            {
              author: 'alice',
              body: 'Да, ограничений по количеству веток нет.'
            }
          ]
        }
      ]
    },
    {
      entityId: 'vedoHub',
      entityType: 'individual',
      threads: [
        {
          author: 'owner',
          body: 'Демонстрационный проект для проверки форка и публикации.'
        }
      ]
    }
  ],
  organization: [
    {
      entityId: 'Organization',
      entityType: 'class',
      threads: [
        {
          author: 'alice',
          body: 'Базовая сущность для организационной структуры.'
        }
      ]
    }
  ],
  product: [
    {
      entityId: 'Product',
      entityType: 'class',
      threads: [
        {
          author: 'bob',
          body: 'Добавить ли сюда цену как отдельное свойство?',
          replies: [
            {
              author: 'alice',
              body: 'Цена уже есть в свойстве price.'
            }
          ]
        }
      ]
    }
  ],
  process: [],
  glossary: [],
  event: []
}

export const STARS = {
  default: ['owner', 'alice', 'bob'],
  demos: ['owner', 'alice', 'bob']
}

export const ISSUES = {
  default: [
    {
      title: 'Validation history resets on gateway restart',
      body: 'Validation history lives in memory, so the history tab is empty after restarting api-gateway.',
      templateId: 'bug',
      author: 'bob'
    },
    {
      title: 'Add bulk export of saved queries',
      body: 'Export all project-visible saved queries as a single archive from the query library.',
      templateId: 'feature',
      author: 'alice'
    }
  ],
  organization: [
    {
      title: 'Should Department have a head position?',
      body: 'Clarify whether department leadership is modelled as a Position or a dedicated property.',
      templateId: 'question',
      author: 'alice'
    }
  ],
  product: [
    {
      title: 'Price datatype uses float instead of decimal',
      body: 'The price property currently maps to xsd:float; consider xsd:decimal for money values.',
      templateId: 'bug',
      author: 'bob'
    }
  ],
  process: [
    {
      title: 'Model approval gate as a Step',
      body: 'Add an explicit approval step to the onboarding process example.',
      templateId: 'feature',
      author: 'alice'
    }
  ],
  glossary: [
    {
      title: 'How to link glossary terms to classes?',
      body: 'Should glossary terms reuse class IDs or attach through a dedicated annotation property?',
      templateId: 'question',
      author: 'bob'
    }
  ],
  event: [
    {
      title: 'DateTime literals lack timezone',
      body: 'Event dates should include an explicit timezone offset in the sample data.',
      templateId: 'bug',
      author: 'alice'
    }
  ]
}

export const SAVED_QUERIES = {
  default: [
    {
      name: 'Classes with comments',
      dialect: 'sparql',
      queryText:
        'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nSELECT ?class ?label ?comment WHERE {\n  ?class a <http://www.w3.org/2002/07/owl#Class> ;\n         rdfs:label ?label .\n  OPTIONAL { ?class rdfs:comment ?comment }\n}\nLIMIT 50',
      visibility: 'project',
      tags: ['ontology', 'documentation']
    },
    {
      name: 'Class hierarchy',
      dialect: 'sparql',
      queryText:
        'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nSELECT ?child ?parent WHERE {\n  ?child rdfs:subClassOf ?parent\n}\nLIMIT 100',
      visibility: 'project',
      tags: ['ontology', 'hierarchy']
    },
    {
      name: 'Recent commits by author',
      dialect: 'cypher',
      queryText:
        'MATCH (c:Commit) RETURN c.author_name AS author, count(*) AS commits ORDER BY commits DESC LIMIT 20',
      visibility: 'project',
      tags: ['versioning']
    }
  ],
  organization: [
    {
      name: 'Organizations with departments',
      dialect: 'cypher',
      queryText:
        'MATCH (o:Organization)-[:hasDepartment]->(d:Department) RETURN o.label AS organization, d.label AS department LIMIT 20',
      visibility: 'project',
      tags: ['organization']
    }
  ],
  product: [
    {
      name: 'Products with categories',
      dialect: 'cypher',
      queryText:
        'MATCH (p:Product)-[:hasCategory]->(c:Category) RETURN p.label AS product, c.label AS category LIMIT 20',
      visibility: 'project',
      tags: ['product']
    }
  ],
  process: [
    {
      name: 'Process steps',
      dialect: 'cypher',
      queryText:
        'MATCH (p:Process)-[:hasStep]->(s:Step) RETURN p.label AS process, s.label AS step LIMIT 20',
      visibility: 'project',
      tags: ['process']
    }
  ],
  glossary: [
    {
      name: 'Terms and definitions',
      dialect: 'cypher',
      queryText:
        'MATCH (t:Term)-[:hasDefinition]->(d:Definition) RETURN t.label AS term, d.label AS definition LIMIT 20',
      visibility: 'project',
      tags: ['glossary']
    }
  ],
  event: [
    {
      name: 'Events and locations',
      dialect: 'cypher',
      queryText:
        'MATCH (e:Event)-[:takesPlaceAt]->(l:Location) RETURN e.label AS event, l.label AS location LIMIT 20',
      visibility: 'project',
      tags: ['event']
    }
  ]
}

export const AGENT_PROPOSALS = [
  {
    entityType: 'class',
    payload: {
      id: 'ReviewNote',
      label: 'Review note',
      comment: 'Draft class proposed by the review assistant.'
    }
  },
  {
    entityType: 'individual',
    payload: {
      label: 'Example review note',
      class_id: 'Comment',
      comment: 'Example individual proposed by the review assistant.'
    }
  }
]
