// Seed definitions for the VEDO Core dev environment.
//
// The default ontology extends specs/domain/ontology.ttl (VEDO Hub domain
// model) with the platform concepts used by the dev seed: versioning, review,
// publishing, collaboration, validation, AI sandboxes, social features and
// support. It also adds an ABox so the workspace, commits, comments, merge
// requests and releases have realistic linked content. The public demo
// projects are loaded from deploy/seeds/vedo-demos/: ENVO/UO/PO from OBO and
// QUDT/Brick from normalized RDF JSON.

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
  description:
    'Default ontology: VEDO Hub domain model (organization, ontologies, versioning, review, publishing, collaboration, AI and support)',
  ontology: {
    name: 'VEDO Hub Domain',
    revision: 'vedo-hub-domain-2026-12-30',
    classes: [
      {
        id: 'ScopeNode',
        label: 'Узел области',
        comment: 'Группа или проект в иерархии организации.',
        annotations: [{ propertyIri: 'skos:altLabel', value: 'Область' }]
      },
      {
        id: 'Group',
        label: 'Группа',
        comment: 'Организационная группа, объединяющая проекты и подгруппы.',
        parents: ['ScopeNode']
      },
      {
        id: 'Project',
        label: 'Проект',
        comment: 'Проект с одной парной онтологией (1:1).',
        parents: ['ScopeNode'],
        annotations: [{ propertyIri: 'skos:altLabel', value: 'Репозиторий' }]
      },
      {
        id: 'User',
        label: 'Пользователь',
        comment: 'Учётная запись участника платформы.'
      },
      {
        id: 'Membership',
        label: 'Членство',
        comment: 'Связь пользователя с областью и его роль.'
      },
      {
        id: 'AuthorProfile',
        label: 'Профиль автора',
        comment: 'Публичный профиль автора онтологий.'
      },
      {
        id: 'OntologyArtifact',
        label: 'Онтология',
        comment: 'Контейнер классов, свойств и индивидов проекта.',
        annotations: [{ propertyIri: 'skos:altLabel', value: 'Граф знаний' }]
      },
      { id: 'Class', label: 'Класс', comment: 'Понятие предметной области в онтологии.' },
      { id: 'Property', label: 'Свойство', comment: 'Бинарное отношение или атрибут класса.' },
      { id: 'Individual', label: 'Индивид', comment: 'Экземпляр класса (ABox).' },
      { id: 'Branch', label: 'Ветка', comment: 'Именованная линия истории коммитов.' },
      {
        id: 'Commit',
        label: 'Коммит',
        comment: 'Атомарное изменение онтологии в ветке.',
        annotations: [{ propertyIri: 'skos:altLabel', value: 'Ревизия' }]
      },
      {
        id: 'MergeRequest',
        label: 'Запрос на слияние',
        comment: 'Предложение изменить защищённую ветку через ревью.',
        annotations: [{ propertyIri: 'skos:altLabel', value: 'MR' }]
      },
      {
        id: 'Release',
        label: 'Релиз',
        comment: 'Опубликованный снимок онтологии с версией и DOI.',
        annotations: [{ propertyIri: 'skos:altLabel', value: 'Публикация' }]
      },
      {
        id: 'Snapshot',
        label: 'Снимок',
        comment: 'Неизменяемое представление онтологии для публичного чтения.'
      },
      { id: 'ApiKey', label: 'API-ключ', comment: 'Ключ доступа к ограниченному снимку.' },
      {
        id: 'Comment',
        label: 'Комментарий',
        comment: 'Обсуждение сущности онтологии или запроса на слияние.'
      },
      { id: 'Issue', label: 'Задача', comment: 'Вопрос или задача по проекту.' },
      {
        id: 'SavedQuery',
        label: 'Сохранённый запрос',
        comment: 'Именованный SPARQL- или Cypher-запрос проекта.'
      },
      {
        id: 'AttributePolicy',
        label: 'Политика атрибутов',
        comment: 'Правило доступа к атрибутам онтологии.'
      },
      {
        id: 'ValidationRun',
        label: 'Запуск валидации',
        comment: 'Результат проверки онтологии на коммите.'
      },
      {
        id: 'AgentSandbox',
        label: 'Песочница агента',
        comment: 'Изолированная ветка для предложений ИИ-агента.'
      },
      {
        id: 'AgentProposal',
        label: 'Предложение агента',
        comment: 'Черновик изменения онтологии от ИИ-агента.'
      },
      {
        id: 'AuditRecord',
        label: 'Запись аудита',
        comment: 'Журнал значимых действий в платформе.'
      },
      { id: 'Star', label: 'Звезда', comment: 'Отметка «нравится» на проекте.' },
      {
        id: 'Fork',
        label: 'Форк',
        comment: 'Копия проекта в личном пространстве пользователя.'
      },
      {
        id: 'SupportTicket',
        label: 'Тикет поддержки',
        comment: 'Обращение пользователя в службу поддержки.'
      }
    ],
    properties: [
      {
        id: 'parentScope',
        label: 'родительская область',
        type: 'object',
        domains: ['ScopeNode'],
        ranges: ['ScopeNode']
      },
      {
        id: 'hasProject',
        label: 'содержит проект',
        type: 'object',
        domains: ['Group'],
        ranges: ['Project']
      },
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
        id: 'sourceBranch',
        label: 'исходная ветка',
        type: 'object',
        domains: ['MergeRequest'],
        ranges: ['Branch']
      },
      {
        id: 'mergesInto',
        label: 'сливается в',
        type: 'object',
        domains: ['MergeRequest'],
        ranges: ['Branch']
      },
      {
        id: 'approvedBy',
        label: 'утверждён участником',
        type: 'object',
        domains: ['MergeRequest'],
        ranges: ['Membership']
      },
      {
        id: 'publishedAs',
        label: 'опубликован как',
        type: 'object',
        domains: ['Commit'],
        ranges: ['Release']
      },
      {
        id: 'hasRelease',
        label: 'имеет релиз',
        type: 'object',
        domains: ['Project'],
        ranges: ['Release']
      },
      {
        id: 'hasSnapshot',
        label: 'содержит снимок',
        type: 'object',
        domains: ['Release'],
        ranges: ['Snapshot']
      },
      {
        id: 'hasApiKey',
        label: 'защищён ключом',
        type: 'object',
        domains: ['Snapshot'],
        ranges: ['ApiKey']
      },
      {
        id: 'hasMember',
        label: 'имеет участника',
        type: 'object',
        domains: ['ScopeNode'],
        ranges: ['Membership']
      },
      {
        id: 'memberUser',
        label: 'пользователь членства',
        type: 'object',
        domains: ['Membership'],
        ranges: ['User']
      },
      {
        id: 'hasProfile',
        label: 'имеет профиль автора',
        type: 'object',
        domains: ['User'],
        ranges: ['AuthorProfile']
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
        domains: [
          'Commit',
          'MergeRequest',
          'Issue',
          'Release',
          'Class',
          'Property',
          'Individual'
        ],
        ranges: ['Comment']
      },
      {
        id: 'repliesTo',
        label: 'ответ на комментарий',
        type: 'object',
        domains: ['Comment'],
        ranges: ['Comment']
      },
      {
        id: 'hasIssue',
        label: 'имеет задачу',
        type: 'object',
        domains: ['Project'],
        ranges: ['Issue']
      },
      {
        id: 'hasSavedQuery',
        label: 'имеет сохранённый запрос',
        type: 'object',
        domains: ['Project'],
        ranges: ['SavedQuery']
      },
      {
        id: 'hasPolicy',
        label: 'имеет политику атрибутов',
        type: 'object',
        domains: ['Project'],
        ranges: ['AttributePolicy']
      },
      {
        id: 'hasValidationRun',
        label: 'имеет запуск валидации',
        type: 'object',
        domains: ['Project'],
        ranges: ['ValidationRun']
      },
      {
        id: 'validatesCommit',
        label: 'проверяет коммит',
        type: 'object',
        domains: ['ValidationRun'],
        ranges: ['Commit']
      },
      {
        id: 'hasSandbox',
        label: 'имеет песочницу агента',
        type: 'object',
        domains: ['Project'],
        ranges: ['AgentSandbox']
      },
      {
        id: 'hasProposal',
        label: 'содержит предложение',
        type: 'object',
        domains: ['AgentSandbox'],
        ranges: ['AgentProposal']
      },
      {
        id: 'hasAuditRecord',
        label: 'имеет запись аудита',
        type: 'object',
        domains: ['Project'],
        ranges: ['AuditRecord']
      },
      {
        id: 'actor',
        label: 'субъект действия',
        type: 'object',
        domains: ['AuditRecord'],
        ranges: ['User']
      },
      {
        id: 'hasStar',
        label: 'имеет звезду',
        type: 'object',
        domains: ['Project'],
        ranges: ['Star']
      },
      {
        id: 'starredBy',
        label: 'поставлена пользователем',
        type: 'object',
        domains: ['Star'],
        ranges: ['User']
      },
      {
        id: 'hasFork',
        label: 'имеет форк',
        type: 'object',
        domains: ['Project'],
        ranges: ['Fork']
      },
      {
        id: 'upstreamProject',
        label: 'форк проекта',
        type: 'object',
        domains: ['Fork'],
        ranges: ['Project']
      },
      {
        id: 'forkedBy',
        label: 'форкнут пользователем',
        type: 'object',
        domains: ['Fork'],
        ranges: ['User']
      },
      {
        id: 'hasSupportTicket',
        label: 'имеет тикет поддержки',
        type: 'object',
        domains: ['Project'],
        ranges: ['SupportTicket']
      },
      {
        id: 'createdBy',
        label: 'создан пользователем',
        type: 'object',
        domains: [
          'Commit',
          'MergeRequest',
          'Comment',
          'Issue',
          'Release',
          'ValidationRun',
          'AgentSandbox',
          'AgentProposal',
          'AuditRecord',
          'SupportTicket'
        ],
        ranges: ['User']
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
        id: 'version',
        label: 'версия',
        type: 'datatype',
        domains: ['Release'],
        xsdType: 'string'
      },
      {
        id: 'tagName',
        label: 'тег релиза',
        type: 'datatype',
        domains: ['Release'],
        xsdType: 'string'
      },
      {
        id: 'message',
        label: 'сообщение коммита',
        type: 'datatype',
        domains: ['Commit'],
        xsdType: 'string'
      },
      {
        id: 'state',
        label: 'состояние',
        type: 'datatype',
        domains: ['MergeRequest', 'Issue'],
        xsdType: 'string'
      },
      {
        id: 'status',
        label: 'статус',
        type: 'datatype',
        domains: ['ValidationRun', 'AgentProposal', 'AgentSandbox'],
        xsdType: 'string'
      },
      {
        id: 'severity',
        label: 'важность',
        type: 'datatype',
        domains: ['SupportTicket', 'Issue'],
        xsdType: 'string'
      },
      {
        id: 'body',
        label: 'текст',
        type: 'datatype',
        domains: ['Comment', 'Issue'],
        xsdType: 'string'
      },
      {
        id: 'queryText',
        label: 'текст запроса',
        type: 'datatype',
        domains: ['SavedQuery'],
        xsdType: 'string'
      },
      {
        id: 'dialect',
        label: 'диалект запроса',
        type: 'datatype',
        domains: ['SavedQuery'],
        xsdType: 'string'
      },
      {
        id: 'pattern',
        label: 'шаблон',
        type: 'datatype',
        domains: ['AttributePolicy'],
        xsdType: 'string'
      },
      {
        id: 'right',
        label: 'право доступа',
        type: 'datatype',
        domains: ['AttributePolicy'],
        xsdType: 'string'
      },
      {
        id: 'keyPrefix',
        label: 'префикс ключа',
        type: 'datatype',
        domains: ['ApiKey'],
        xsdType: 'string'
      },
      {
        id: 'handle',
        label: 'идентификатор автора',
        type: 'datatype',
        domains: ['AuthorProfile'],
        xsdType: 'string'
      },
      {
        id: 'createdAt',
        label: 'создано',
        type: 'datatype',
        domains: [
          'Commit',
          'Release',
          'Issue',
          'Comment',
          'ValidationRun',
          'AuditRecord',
          'SupportTicket',
          'Star',
          'Fork'
        ],
        xsdType: 'dateTime'
      },
      {
        id: 'isAggregateRoot',
        label: 'агрегатный корень',
        type: 'datatype',
        xsdType: 'boolean'
      },
      {
        id: 'skos:altLabel',
        label: 'синоним',
        type: 'annotation'
      }
    ],
    individuals: [
      { id: 'vedoDevGroup', classId: 'Group', label: 'VEDO Dev' },
      {
        id: 'platformGroup',
        classId: 'Group',
        label: 'Platform',
        refs: [
          { propertyId: 'parentScope', targetId: 'vedoDevGroup' },
          { propertyId: 'hasProject', targetId: 'vedoHub' }
        ]
      },
      {
        id: 'ownerUser',
        classId: 'User',
        label: 'VEDO Owner',
        refs: [{ propertyId: 'hasProfile', targetId: 'ownerProfile' }]
      },
      {
        id: 'aliceUser',
        classId: 'User',
        label: 'Alice Researcher',
        refs: [{ propertyId: 'hasProfile', targetId: 'aliceProfile' }]
      },
      { id: 'bobUser', classId: 'User', label: 'Bob Analyst' },
      {
        id: 'ownerProfile',
        classId: 'AuthorProfile',
        label: 'VEDO Owner',
        literals: [{ propertyId: 'handle', value: 'user-123', xsdType: 'string' }]
      },
      {
        id: 'aliceProfile',
        classId: 'AuthorProfile',
        label: 'Alice Researcher',
        literals: [{ propertyId: 'handle', value: 'alice', xsdType: 'string' }]
      },
      {
        id: 'vedoHub',
        classId: 'Project',
        label: 'VEDO Hub',
        comment: 'Демонстрационный проект онтологии домена VEDO Hub.',
        literals: [{ propertyId: 'visibility', value: 'Private', xsdType: 'string' }],
        refs: [
          { propertyId: 'parentScope', targetId: 'platformGroup' },
          { propertyId: 'hasMember', targetId: 'ownerMembership' },
          { propertyId: 'hasMember', targetId: 'aliceMembership' },
          { propertyId: 'hasMember', targetId: 'bobMembership' },
          { propertyId: 'hasSupportTicket', targetId: 'supportTicket1' },
          { propertyId: 'hasIssue', targetId: 'issue1' },
          { propertyId: 'hasSavedQuery', targetId: 'savedQuery1' },
          { propertyId: 'hasPolicy', targetId: 'policy1' },
          { propertyId: 'hasValidationRun', targetId: 'validationRun1' },
          { propertyId: 'hasSandbox', targetId: 'agentSandbox1' },
          { propertyId: 'hasAuditRecord', targetId: 'auditRecord1' },
          { propertyId: 'hasRelease', targetId: 'release1' },
          { propertyId: 'hasStar', targetId: 'star1' },
          { propertyId: 'hasFork', targetId: 'fork1' }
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
        id: 'ownerMembership',
        classId: 'Membership',
        label: 'VEDO Owner — Owner',
        literals: [{ propertyId: 'role', value: 'Owner', xsdType: 'string' }],
        refs: [{ propertyId: 'memberUser', targetId: 'ownerUser' }]
      },
      {
        id: 'aliceMembership',
        classId: 'Membership',
        label: 'Alice — Maintainer',
        literals: [{ propertyId: 'role', value: 'Maintainer', xsdType: 'string' }],
        refs: [{ propertyId: 'memberUser', targetId: 'aliceUser' }]
      },
      {
        id: 'bobMembership',
        classId: 'Membership',
        label: 'Bob — Developer',
        literals: [{ propertyId: 'role', value: 'Developer', xsdType: 'string' }],
        refs: [{ propertyId: 'memberUser', targetId: 'bobUser' }]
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
        id: 'reviewBranch',
        classId: 'Branch',
        label: 'feature/review-notes',
        comment: 'Ветка с предложением добавить класс ReviewNote.',
        literals: [{ propertyId: 'isProtected', value: 'false', xsdType: 'boolean' }],
        refs: [{ propertyId: 'hasCommit', targetId: 'reviewCommit' }]
      },
      {
        id: 'initialCommit',
        classId: 'Commit',
        label: 'Initial ontology',
        comment: 'Первый коммит с классами, свойствами и примерами индивидов.',
        literals: [
          { propertyId: 'message', value: 'Initial ontology', xsdType: 'string' },
          { propertyId: 'createdAt', value: '2026-01-15T10:00:00Z', xsdType: 'dateTime' }
        ],
        refs: [
          { propertyId: 'publishedAs', targetId: 'release1' },
          { propertyId: 'hasComment', targetId: 'demoComment' },
          { propertyId: 'createdBy', targetId: 'aliceUser' }
        ]
      },
      {
        id: 'reviewCommit',
        classId: 'Commit',
        label: 'Add review note class',
        literals: [
          { propertyId: 'message', value: 'Add review note class', xsdType: 'string' },
          { propertyId: 'createdAt', value: '2026-02-01T09:30:00Z', xsdType: 'dateTime' }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'aliceUser' }]
      },
      {
        id: 'mergeRequest1',
        classId: 'MergeRequest',
        label: 'Add review note class',
        comment: 'Предложение добавить ReviewNote в основную ветку.',
        literals: [{ propertyId: 'state', value: 'open', xsdType: 'string' }],
        refs: [
          { propertyId: 'sourceBranch', targetId: 'reviewBranch' },
          { propertyId: 'mergesInto', targetId: 'mainBranch' },
          { propertyId: 'createdBy', targetId: 'aliceUser' },
          { propertyId: 'approvedBy', targetId: 'aliceMembership' },
          { propertyId: 'hasComment', targetId: 'mrComment' }
        ]
      },
      {
        id: 'release1',
        classId: 'Release',
        label: 'v1.0.0',
        comment: 'Первый публичный релиз онтологии.',
        literals: [
          { propertyId: 'doi', value: '10.5281/vedo.hub.demo', xsdType: 'string' },
          { propertyId: 'version', value: '1.0.0', xsdType: 'string' },
          { propertyId: 'tagName', value: 'v1.0.0', xsdType: 'string' },
          { propertyId: 'createdAt', value: '2026-01-20T12:00:00Z', xsdType: 'dateTime' }
        ],
        refs: [{ propertyId: 'hasSnapshot', targetId: 'snapshot1' }]
      },
      {
        id: 'snapshot1',
        classId: 'Snapshot',
        label: 'v1.0.0 public snapshot',
        comment: 'Публичный снимок релиза v1.0.0.',
        refs: [{ propertyId: 'hasApiKey', targetId: 'apiKey1' }]
      },
      {
        id: 'apiKey1',
        classId: 'ApiKey',
        label: 'vedo_demo_public_key',
        literals: [{ propertyId: 'keyPrefix', value: 'vedo_pk_', xsdType: 'string' }]
      },
      {
        id: 'demoComment',
        classId: 'Comment',
        label: 'Комментарий к классу Commit',
        comment: 'Коммит хранит только дельту изменений, а Neo4j материализуется при checkout.',
        literals: [
          {
            propertyId: 'body',
            value: 'Коммит хранит только дельту изменений, а Neo4j материализуется при checkout.',
            xsdType: 'string'
          },
          { propertyId: 'createdAt', value: '2026-01-15T10:05:00Z', xsdType: 'dateTime' }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'aliceUser' }]
      },
      {
        id: 'mrComment',
        classId: 'Comment',
        label: 'Проверка ReviewNote',
        comment: 'Проверил: класс ReviewNote не конфликтует с базовой онтологией.',
        literals: [
          {
            propertyId: 'body',
            value: 'Проверил: класс ReviewNote не конфликтует с базовой онтологией.',
            xsdType: 'string'
          }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'bobUser' }]
      },
      {
        id: 'issue1',
        classId: 'Issue',
        label: 'Add bulk export of saved queries',
        literals: [
          {
            propertyId: 'body',
            value: 'Export all project-visible saved queries as a single archive from the query library.',
            xsdType: 'string'
          },
          { propertyId: 'state', value: 'open', xsdType: 'string' },
          { propertyId: 'severity', value: 'P2', xsdType: 'string' }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'bobUser' }]
      },
      {
        id: 'savedQuery1',
        classId: 'SavedQuery',
        label: 'Class hierarchy',
        literals: [
          { propertyId: 'dialect', value: 'sparql', xsdType: 'string' },
          {
            propertyId: 'queryText',
            value:
              'PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nSELECT ?child ?parent WHERE { ?child rdfs:subClassOf ?parent }\nLIMIT 100',
            xsdType: 'string'
          }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'aliceUser' }]
      },
      {
        id: 'policy1',
        classId: 'AttributePolicy',
        label: 'Confidential prefix read rule',
        literals: [
          { propertyId: 'pattern', value: 'ex:confidential/', xsdType: 'string' },
          { propertyId: 'right', value: 'read', xsdType: 'string' }
        ]
      },
      {
        id: 'validationRun1',
        classId: 'ValidationRun',
        label: 'Validation #1',
        literals: [
          { propertyId: 'status', value: 'passed', xsdType: 'string' },
          { propertyId: 'createdAt', value: '2026-01-15T10:10:00Z', xsdType: 'dateTime' }
        ],
        refs: [
          { propertyId: 'validatesCommit', targetId: 'initialCommit' },
          { propertyId: 'createdBy', targetId: 'ownerUser' }
        ]
      },
      {
        id: 'agentSandbox1',
        classId: 'AgentSandbox',
        label: 'review-assistant',
        literals: [{ propertyId: 'status', value: 'active', xsdType: 'string' }],
        refs: [
          { propertyId: 'hasProposal', targetId: 'proposal1' },
          { propertyId: 'createdBy', targetId: 'aliceUser' }
        ]
      },
      {
        id: 'proposal1',
        classId: 'AgentProposal',
        label: 'Add ReviewNote class',
        literals: [{ propertyId: 'status', value: 'accepted', xsdType: 'string' }],
        refs: [{ propertyId: 'createdBy', targetId: 'aliceUser' }]
      },
      {
        id: 'auditRecord1',
        classId: 'AuditRecord',
        label: 'Seeded ontology import',
        literals: [
          { propertyId: 'createdAt', value: '2026-01-15T10:00:00Z', xsdType: 'dateTime' }
        ],
        refs: [{ propertyId: 'actor', targetId: 'ownerUser' }]
      },
      {
        id: 'star1',
        classId: 'Star',
        label: 'Alice starred VEDO Hub',
        refs: [{ propertyId: 'starredBy', targetId: 'aliceUser' }]
      },
      {
        id: 'fork1',
        classId: 'Fork',
        label: 'Fork of VEDO Hub',
        refs: [
          { propertyId: 'upstreamProject', targetId: 'vedoHub' },
          { propertyId: 'forkedBy', targetId: 'bobUser' }
        ]
      },
      {
        id: 'supportTicket1',
        classId: 'SupportTicket',
        label: 'Тикет #1',
        comment: 'Проверить отображение истории коммитов в рабочем пространстве.',
        literals: [
          { propertyId: 'severity', value: 'P2', xsdType: 'string' },
          { propertyId: 'state', value: 'open', xsdType: 'string' }
        ],
        refs: [{ propertyId: 'createdBy', targetId: 'bobUser' }]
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
    key: 'envo',
    loader: 'obo',
    name: 'ENVO',
    slug: 'envo',
    description: 'Environment Ontology (ENVO): environments, materials, biomes, processes and habitats',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'uo',
    loader: 'obo',
    name: 'UO',
    slug: 'uo',
    description: 'Units of Measurement Ontology (UO): measurement units and their definitions',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'po',
    loader: 'obo',
    name: 'PO',
    slug: 'po',
    description: 'Plant Ontology (PO): plant anatomy, morphology and developmental stages',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'qudt',
    loader: 'json',
    name: 'QUDT',
    slug: 'qudt',
    description:
      'Quantities, Units, Dimensions and Types (QUDT): quantities, units, dimensions, constants and prefixes',
    visibility: 'Public',
    group: 'demos'
  },
  {
    key: 'brick',
    loader: 'json',
    name: 'Brick',
    slug: 'brick',
    description:
      'Brick Schema: smart-building entities, locations, points, equipment and tags',
    visibility: 'Public',
    group: 'demos'
  }
]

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
  ]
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
