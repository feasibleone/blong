import { validationHandlers } from '@feasibleone/blong'
import { Type, type Static } from 'typebox'

type EipScalar = Static<typeof EipScalar>
const EipScalar = Type.Union([
  Type.String(),
  Type.Number(),
  Type.Boolean(),
  Type.Null()
])

type EipRecord = Static<typeof EipRecord>
const EipRecord = Type.Object(
  {},
  {
    additionalProperties: Type.Union([EipScalar, Type.Array(EipScalar)])
  }
)

type EipValue = Static<typeof EipValue>
const EipValue = Type.Union([
  EipScalar,
  Type.Array(EipScalar),
  EipRecord,
  Type.Array(EipRecord)
])

type EipMessage = Static<typeof EipMessage>
const EipMessage = Type.Object(
  {},
  {
    additionalProperties: EipValue
  }
)

type EipResult = Static<typeof EipResult>
const EipResult = Type.Union([EipValue, EipMessage])

type eipMessageAggregate = Static<typeof eipMessageAggregate>
const eipMessageAggregate = Type.Function(
  [EipRecord],
  Type.Union([EipResult, Type.Null()]),
  {
    description:
      'Aggregator: collects messages until the batch size (3) is reached, then stores the batch via mockDataStore and returns the result. Returns undefined while still accumulating.'
  }
)

type eipMessageClaim = Static<typeof eipMessageClaim>
const eipMessageClaim = Type.Function([EipMessage], EipResult, {
  description:
    'Claim Check: stores the message via mockDataSave and obtains an ID, then retrieves the stored message via mockDataGet using that ID.'
})

type eipMessageCompose = Static<typeof eipMessageCompose>
const eipMessageCompose = Type.Function(
  [
    Type.Object({
      part1: EipRecord,
      part2: EipRecord
    })
  ],
  EipMessage,
  {
    description:
      'Composer: calls handler A with part1 and handler B with part2 in parallel, then merges the two results into a single response.'
  }
)

type eipMessageDynamic = Static<typeof eipMessageDynamic>
const eipMessageDynamic = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        destination: Type.String()
      })
    ])
  ],
  EipResult,
  {
    description:
      'Dynamic Router: routes to a handler determined at runtime by the destination name'
  }
)

type eipMessageEnrich = Static<typeof eipMessageEnrich>
const eipMessageEnrich = Type.Function([EipMessage], EipResult, {
  description:
    'Content Enricher: fetches additional data via mockDataEnrich, merges it with the incoming params, then calls mockItemProcess with the enriched message.'
})

type eipMessageFilter = Static<typeof eipMessageFilter>
const eipMessageFilter = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        condition: Type.Boolean()
      })
    ])
  ],
  Type.Union([EipResult, Type.Null()]),
  {
    description:
      'Message Filter: forwards the message only if the condition field is true'
  }
)

type eipMessageNormalize = Static<typeof eipMessageNormalize>
const eipMessageNormalize = Type.Function(
  [
    Type.Object({
      format: Type.String(),
      value: EipValue
    })
  ],
  EipResult,
  {
    description:
      "Normalizer: converts the value to a standard representation based on the format field, then calls mockItemProcess with the normalised message. Supported formats: 'uppercase', 'lowercase', 'trim' (defaults to string coercion)."
  }
)

type eipMessagePipes = Static<typeof eipMessagePipes>
const eipMessagePipes = Type.Function([EipMessage], EipMessage, {
  description:
    'Pipes and Filters: passes message through handler A then handler B in sequence'
})

type eipMessageRecipient = Static<typeof eipMessageRecipient>
const eipMessageRecipient = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        sequential: Type.Optional(Type.Boolean())
      })
    ])
  ],
  Type.Array(EipMessage),
  {
    description:
      'Recipient List: sends the message to handler A and handler B. Use sequential=true for sequential execution, otherwise runs in parallel.'
  }
)

type eipMessageReturn = Static<typeof eipMessageReturn>
const eipMessageReturn = Type.Function(
  [
    Type.Object({
      result: EipResult
    })
  ],
  EipResult,
  { description: 'Request-Reply: returns the given result unchanged' }
)

type eipMessageRoute = Static<typeof eipMessageRoute>
const eipMessageRoute = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        destination: Type.String()
      })
    ])
  ],
  EipResult,
  {
    description:
      'Content Based Router: routes to handler A or B based on the destination field'
  }
)

type eipMessageScatter = Static<typeof eipMessageScatter>
const eipMessageScatter = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        destinations: Type.Array(Type.String())
      })
    ])
  ],
  Type.Array(EipMessage),
  {
    description:
      'Scatter Gatherer: sends the message to each handler named in the destinations array, then collects and returns all results.'
  }
)

type eipMessageSimplify = Static<typeof eipMessageSimplify>
const eipMessageSimplify = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        skip: Type.Optional(EipValue)
      })
    ])
  ],
  EipResult,
  {
    description:
      'Content Filter: removes unwanted fields (skip) from the message before forwarding the simplified message to mockItemProcess.'
  }
)

type eipMessageSort = Static<typeof eipMessageSort>
const eipMessageSort = Type.Function(
  [
    Type.Intersect([
      EipMessage,
      Type.Object({
        order: Type.Number()
      })
    ])
  ],
  Type.Union([Type.Array(EipMessage), Type.Null()]),
  {
    description:
      'Resequencer: collects messages until the batch size (3) is reached, sorts them by the order field, then processes each via mockItemProcess. Returns undefined while still accumulating.'
  }
)

type eipMessageSplit = Static<typeof eipMessageSplit>
const eipMessageSplit = Type.Function(
  [
    Type.Object({
      items: Type.Array(EipResult),
      sequential: Type.Optional(Type.Boolean())
    })
  ],
  Type.Array(EipMessage),
  {
    description:
      'Splitter: breaks a message into individual items and processes each via mockItemProcess. Use sequential=true for sequential execution, otherwise runs in parallel.'
  }
)

type eipMessageWrap = Static<typeof eipMessageWrap>
const eipMessageWrap = Type.Function([EipMessage], EipResult, {
  description:
    'Envelope Wrapper: encodes params as a base64 payload and forwards the envelope to mockItemProcess.'
})

export default validationHandlers({
  eipMessageAggregate,
  eipMessageClaim,
  eipMessageCompose,
  eipMessageDynamic,
  eipMessageEnrich,
  eipMessageFilter,
  eipMessageNormalize,
  eipMessagePipes,
  eipMessageRecipient,
  eipMessageReturn,
  eipMessageRoute,
  eipMessageScatter,
  eipMessageSimplify,
  eipMessageSort,
  eipMessageSplit,
  eipMessageWrap
})

declare module '@feasibleone/blong' {
  interface ISchema {
    eipMessageAggregate(
      params: Parameters<eipMessageAggregate>[0],
      $meta: IMeta
    ): ReturnType<eipMessageAggregate>
    eipMessageClaim(
      params: Parameters<eipMessageClaim>[0],
      $meta: IMeta
    ): ReturnType<eipMessageClaim>
    eipMessageCompose(
      params: Parameters<eipMessageCompose>[0],
      $meta: IMeta
    ): ReturnType<eipMessageCompose>
    eipMessageDynamic(
      params: Parameters<eipMessageDynamic>[0],
      $meta: IMeta
    ): ReturnType<eipMessageDynamic>
    eipMessageEnrich(
      params: Parameters<eipMessageEnrich>[0],
      $meta: IMeta
    ): ReturnType<eipMessageEnrich>
    eipMessageFilter(
      params: Parameters<eipMessageFilter>[0],
      $meta: IMeta
    ): ReturnType<eipMessageFilter>
    eipMessageNormalize(
      params: Parameters<eipMessageNormalize>[0],
      $meta: IMeta
    ): ReturnType<eipMessageNormalize>
    eipMessagePipes(
      params: Parameters<eipMessagePipes>[0],
      $meta: IMeta
    ): ReturnType<eipMessagePipes>
    eipMessageRecipient(
      params: Parameters<eipMessageRecipient>[0],
      $meta: IMeta
    ): ReturnType<eipMessageRecipient>
    eipMessageReturn(
      params: Parameters<eipMessageReturn>[0],
      $meta: IMeta
    ): ReturnType<eipMessageReturn>
    eipMessageRoute(
      params: Parameters<eipMessageRoute>[0],
      $meta: IMeta
    ): ReturnType<eipMessageRoute>
    eipMessageScatter(
      params: Parameters<eipMessageScatter>[0],
      $meta: IMeta
    ): ReturnType<eipMessageScatter>
    eipMessageSimplify(
      params: Parameters<eipMessageSimplify>[0],
      $meta: IMeta
    ): ReturnType<eipMessageSimplify>
    eipMessageSort(
      params: Parameters<eipMessageSort>[0],
      $meta: IMeta
    ): ReturnType<eipMessageSort>
    eipMessageSplit(
      params: Parameters<eipMessageSplit>[0],
      $meta: IMeta
    ): ReturnType<eipMessageSplit>
    eipMessageWrap(
      params: Parameters<eipMessageWrap>[0],
      $meta: IMeta
    ): ReturnType<eipMessageWrap>
  }
}
